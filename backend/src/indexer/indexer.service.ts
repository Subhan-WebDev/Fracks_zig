import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { ChainClient } from "./chain-client";
import { getIndexerConfig } from "./indexer.config";
import type {
  FactoryTokenInfo,
  TokenAssetInfo,
  TokenInfoResponse,
  RolesResponse,
  RedemptionRequestResponse,
} from "./types";

@Injectable()
export class IndexerService {
  private config = getIndexerConfig();
  private client = new ChainClient(this.config.restEndpoint);

  constructor(private prisma: PrismaService) {}

  async syncOnce() {
    console.log(`[Indexer] Sync start ${new Date().toISOString()}`);
    await this.updateState("RUNNING");
    try {
      await this.confirmPendingTransactions();
      const factoryTokens = await this.fetchAllFactoryTokens();
      await this.upsertAssets(factoryTokens);

      const tokenContracts = [
        ...new Set([
          ...this.config.tokenContracts,
          ...factoryTokens.map((token) => token.contract_address),
        ]),
      ];

      for (const contract of tokenContracts) {
        await this.syncToken(contract);
      }

      await this.confirmPendingTransactions();
      await this.updateState("IDLE", null);
      console.log(`[Indexer] Sync complete ${new Date().toISOString()}`);
    } catch (error: any) {
      const message =
        error instanceof Error
          ? `${error.message}\n${error.stack || ""}`.trim()
          : String(error);
      console.error("Indexer error:", message);
      await this.updateState("ERROR", message || "Indexer failed");
      console.log(`[Indexer] Sync failed ${new Date().toISOString()}`);
      throw error;
    }
  }

  private async fetchAllFactoryTokens(): Promise<FactoryTokenInfo[]> {
    const tokens: FactoryTokenInfo[] = [];
    let startAfter: number | undefined;
    const limit = 50;

    while (true) {
      const query = {
        all_tokens: { start_after: startAfter, limit },
      };

      const response = await this.client.querySmart<{
        tokens: FactoryTokenInfo[];
      }>(this.config.factoryContract, query);

      if (!response.tokens || response.tokens.length === 0) {
        break;
      }

      tokens.push(...response.tokens);
      startAfter = response.tokens[response.tokens.length - 1].asset_id;
      if (response.tokens.length < limit) {
        break;
      }
    }

    return tokens;
  }

  private async upsertAssets(tokens: FactoryTokenInfo[]) {
    for (const token of tokens) {
      const assetMetadata = token.metadata
        ? this.safeParseJson(token.metadata)
        : {};
      const complianceModules = {
        max_balance_module: token.max_balance_module,
        max_holders_module: token.max_holders_module,
        time_lock_module: token.time_lock_module,
        transfer_window_module: token.transfer_window_module,
        conditional_transfer_module: token.conditional_transfer_module,
      };
      const metadata = {
        ...(typeof assetMetadata === "object" ? assetMetadata : { value: assetMetadata }),
        identity_registry: token.identity_registry,
        trusted_issuers_registry: token.trusted_issuers_registry,
        claim_topics_registry: token.claim_topics_registry,
        compliance: token.compliance,
        compliance_active: token.compliance_active ?? true,
        compliance_agent: token.compliance_agent,
        ...complianceModules,
      };
      await this.prisma.asset.upsert({
        where: { tokenContract: token.contract_address },
        update: {
          factoryAssetId: token.asset_id,
          referenceId: token.reference_id,
          name: token.name,
          symbol: token.symbol,
          description: token.description,
          issuerWallet: token.legal_owner,
          legalOwner: token.legal_owner,
          metadata,
          identityRegistry: token.identity_registry,
          trustedIssuersRegistry: token.trusted_issuers_registry,
          claimTopicsRegistry: token.claim_topics_registry,
          complianceContract: token.compliance,
          complianceModules,
          deployedAt: new Date(token.deployed_at * 1000),
        },
        create: {
          factoryAssetId: token.asset_id,
          tokenContract: token.contract_address,
          referenceId: token.reference_id,
          name: token.name,
          symbol: token.symbol,
          description: token.description,
          issuerWallet: token.legal_owner,
          legalOwner: token.legal_owner,
          metadata,
          identityRegistry: token.identity_registry,
          trustedIssuersRegistry: token.trusted_issuers_registry,
          claimTopicsRegistry: token.claim_topics_registry,
          complianceContract: token.compliance,
          complianceModules,
          deployedAt: new Date(token.deployed_at * 1000),
        },
      });
    }
  }

  private async syncToken(tokenContract: string) {
    const tokenInfo = await this.client
      .querySmart<TokenInfoResponse>(tokenContract, { token_info: {} })
      .catch(() => null);

    if (tokenInfo) {
      await this.prisma.tokenState.upsert({
        where: { tokenContract },
        update: {
          name: tokenInfo.name,
          symbol: tokenInfo.symbol,
          decimals: tokenInfo.decimals,
          totalSupply: tokenInfo.total_supply,
        },
        create: {
          tokenContract,
          name: tokenInfo.name,
          symbol: tokenInfo.symbol,
          decimals: tokenInfo.decimals,
          totalSupply: tokenInfo.total_supply,
        },
      });
    }

    const roles = await this.client
      .querySmart<RolesResponse>(tokenContract, { roles: {} })
      .catch(() => null);

    if (roles) {
      await this.prisma.asset.updateMany({
        where: { tokenContract },
        data: {
          issuerWallet: roles.issuer,
          legalOwner: roles.owner,
          tokenOwner: roles.owner,
          tokenIssuer: roles.issuer,
          tokenController: roles.controller,
        },
      });
    }

    const suite = await this.prisma.asset.findUnique({ where: { tokenContract } });
    if (suite?.complianceContract) {
      const moduleResponse = await this.client
        .querySmart<{ modules?: Array<{ address: string; name: string }> }>(suite.complianceContract, { modules: {} })
        .catch(() => null);
      if (moduleResponse?.modules) {
        await this.prisma.asset.update({
          where: { tokenContract },
          data: { complianceModules: moduleResponse.modules },
        });
      }
    }

    const assets = await this.scanTokenAssets(tokenContract);
    for (const asset of assets) {
      const metadata = asset.metadata
        ? this.safeParseJson(asset.metadata)
        : null;
      await this.prisma.tokenAsset.upsert({
        where: {
          tokenContract_assetId: {
            tokenContract,
            assetId: asset.asset_id,
          },
        },
        update: {
          referenceId: asset.reference_id,
          description: asset.description,
          legalOwner: asset.legal_owner,
          metadata,
          totalTokenized: asset.total_tokenized,
        },
        create: {
          tokenContract,
          assetId: asset.asset_id,
          referenceId: asset.reference_id,
          description: asset.description,
          legalOwner: asset.legal_owner,
          metadata,
          totalTokenized: asset.total_tokenized,
        },
      });
    }

    const redemptions = await this.client
      .querySmart<RedemptionRequestResponse[]>(tokenContract, {
        redemption_requests: { limit: 50 },
      })
      .catch(() => []);

    for (const redemption of redemptions) {
      const existing = await this.prisma.redemptionRequest.findFirst({
        where: {
          tokenContract,
          requestId: redemption.id,
        },
      });

      const status = redemption.approved ? "APPROVED" : "PENDING";
      if (existing) {
        await this.prisma.redemptionRequest.update({
          where: { id: existing.id },
          data: { status },
        });
      } else {
        await this.prisma.redemptionRequest.create({
          data: {
            requestId: redemption.id,
            tokenContract,
            assetId: redemption.asset_id,
            requester: redemption.requester,
            amount: redemption.amount,
            reason: redemption.reason || undefined,
            status,
          },
        });
      }
    }

    const discoveredWallets = await this.discoverWalletsFromTxs(tokenContract);
    if (discoveredWallets.length > 0) {
      await this.prisma.trackedWallet.createMany({
        data: discoveredWallets.map((walletAddress) => ({
          walletAddress,
          label: "tx-scan",
        })),
        skipDuplicates: true,
      });
    }

    const userWallets = await this.prisma.user.findMany({
      where: { walletAddress: { not: null } },
      select: { walletAddress: true },
    });
    const trackedWallets = await this.prisma.trackedWallet.findMany({
      select: { walletAddress: true },
    });

    const walletAddresses = Array.from(
      new Set(
        [
          ...userWallets,
          ...trackedWallets,
          ...discoveredWallets.map((walletAddress) => ({ walletAddress })),
        ]
          .map((entry) => entry.walletAddress)
          .filter((address): address is string => !!address)
      )
    );

    for (const walletAddress of walletAddresses) {
      let balance = "0";
      try {
        const response = await this.client.querySmart<{ balance?: string }>(
          tokenContract,
          {
            balance: { address: walletAddress },
          }
        );
        if (typeof response.balance === "string") {
          balance = response.balance;
        }
      } catch {
        balance = "0";
      }

      const normalizedBalance = typeof balance === "string" ? balance : "0";

      await this.prisma.tokenBalance.upsert({
        where: {
          tokenContract_walletAddress: {
            tokenContract,
            walletAddress,
          },
        },
        update: { balance: normalizedBalance },
        create: {
          tokenContract,
          walletAddress,
          balance: normalizedBalance,
        },
      });
    }
  }

  private async scanTokenAssets(tokenContract: string) {
    const assets: TokenAssetInfo[] = [];
    for (let id = 1; id <= this.config.maxAssetScan; id += 1) {
      try {
        const asset = await this.client.querySmart<TokenAssetInfo>(
          tokenContract,
          { asset_info: { asset_id: id } }
        );
        assets.push(asset);
      } catch {
        break;
      }
    }
    return assets;
  }

  private async confirmPendingTransactions() {
    const pending = await this.prisma.chainTransaction.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 100,
    });

    for (const record of pending) {
      const chainTx = await this.client.queryTx(record.txHash).catch(() => null);
      if (!chainTx?.height || chainTx.code === undefined) continue;

      const logEvents = (chainTx.logs ?? []).flatMap((log) => log.events ?? []);
      const events = logEvents.length ? logEvents : Array.from(chainTx.events ?? []);
      const flattened = events.map((event, eventIndex) => {
        const contractAddress = event.attributes.find(
          (attribute) => attribute.key === "_contract_address",
        )?.value;
        return {

          eventIndex,
          eventType: event.type,
          contractAddress,
          attributes: event.attributes,
        };
      });
      const attributes = events.flatMap((event) => event.attributes);
      const expectedActions: Record<string, string> = {
        DEPLOY_TOKEN_SUITE: "create_token", ISSUE_CLAIM: "add_claim",
        REGISTER_IDENTITY: "register_identity", MINT: "mint",
      };
      const expectedAction = expectedActions[record.actionType];
      const matchesContract = !record.expectedContract || attributes.some((attribute) =>
        attribute.key === "_contract_address" && attribute.value === record.expectedContract,
      );
      const matchesActor = attributes.some((attribute) =>
        ["sender", "operator"].includes(attribute.key) &&
        attribute.value.toLowerCase() === record.actorWallet.toLowerCase(),
      );
      const matchesAction = !expectedAction || attributes.some((attribute) =>
        ["action", "method"].includes(attribute.key) && attribute.value === expectedAction,
      );
      const exactExecute = chainTx.messages?.some((message) => {
        if (
          message.contract !== record.expectedContract ||
          message.sender?.toLowerCase() !== record.actorWallet.toLowerCase()
        ) return false;
        try {
          const parsed = typeof message.msg === "string"
            ? JSON.parse(Buffer.from(message.msg, "base64").toString("utf8"))
            : message.msg;
          return this.canonicalJson(parsed) === this.canonicalJson(record.expectedMessage);
        } catch {
          return false;
        }
      }) ?? false;
      const validationError = !exactExecute ? "Confirmed transaction message did not exactly match the authorized workflow"
        : !matchesContract ? "Confirmed transaction did not execute the expected contract"
        : !matchesActor ? "Confirmed transaction sender did not match the recorded wallet"
        : !matchesAction ? "Confirmed transaction did not contain the expected contract action" : undefined;
      const successful = Number(chainTx.code) === 0 && !validationError;

      await this.prisma.$transaction(async (tx) => {
        await tx.chainTransaction.update({
          where: { id: record.id },
          data: {
            status: successful ? "CONFIRMED" : "FAILED",
            blockHeight: Number(chainTx.height),
            code: Number(chainTx.code),
            rawLog: chainTx.raw_log || validationError,
            confirmedAt: new Date(),
            events: { createMany: { data: flattened, skipDuplicates: true } },
          },
        });

        if (!successful) {
          if (record.actionType === "DEPLOY_TOKEN_SUITE" && record.assetApplicationId) {
            await tx.assetApplication.update({
              where: { id: record.assetApplicationId },
              data: { status: "APPROVED_FOR_DEPLOYMENT", deploymentTxHash: null },
            });
          }
          if (record.actionType === "ISSUE_CLAIM" && record.purchaseRequestId) {
            const expected = (record.expectedMessage ?? {}) as Record<string, any>;
            const topic = Number(expected?.add_claim?.topic);
            await tx.claimReviewTask.updateMany({
              where: { purchaseRequestId: record.purchaseRequestId, topic, status: "AWAITING_CHAIN" },
              data: { status: "PENDING", rejectionReason: chainTx.raw_log || validationError || "Chain transaction failed" },
            });
          }
          return;
        }

        if (record.actionType === "DEPLOY_TOKEN_SUITE" && record.assetApplicationId) {
          const attributes = events.flatMap((event) => event.attributes);
          const tokenContract =
            attributes.find((attribute) => attribute.key === "suite_ready")?.value ??
            attributes.find((attribute) => ["token", "token_contract"].includes(attribute.key))?.value;
          const assetIdRaw = attributes.find((attribute) => attribute.key === "asset_id")?.value;
          await tx.assetApplication.update({
            where: { id: record.assetApplicationId },
            data: {
              status: "DEPLOYED",
              deploymentTxHash: record.txHash,
              deployedTokenContract: tokenContract,
              deployedFactoryAssetId: assetIdRaw ? Number(assetIdRaw) : undefined,
            },
          });
        }

        if (record.actionType === "ISSUE_CLAIM" && record.purchaseRequestId) {
          const expected = (record.expectedMessage ?? {}) as Record<string, any>;
          const topic = Number(expected?.add_claim?.topic);
          await tx.claimReviewTask.updateMany({
            where: { purchaseRequestId: record.purchaseRequestId, topic },
            data: { status: "APPROVED", claimTxHash: record.txHash },
          });
          const remaining = await tx.claimReviewTask.count({
            where: { purchaseRequestId: record.purchaseRequestId, status: { not: "APPROVED" } },
          });
          if (remaining === 0) {
            await tx.purchaseRequest.update({
              where: { id: record.purchaseRequestId },
              data: { status: "PENDING_ISSUER_REVIEW" },
            });
          }
        }

        if (record.actionType === "REGISTER_IDENTITY" && record.purchaseRequestId) {
          await tx.purchaseRequest.update({
            where: { id: record.purchaseRequestId },
            data: { status: "IDENTITY_REGISTERED", identityTxHash: record.txHash },
          });
        }

        if (record.actionType === "MINT" && record.purchaseRequestId) {
          await tx.purchaseRequest.update({
            where: { id: record.purchaseRequestId },
            data: { status: "COMPLETED", mintTxHash: record.txHash },
          });
        }
      });
    }
  }

  private async updateState(status: string, error?: string | null) {
    const existing = await this.prisma.indexerState.findFirst();
    if (!existing) {
      await this.prisma.indexerState.create({
        data: { status, error: error ?? null, lastRunAt: new Date() },
      });
      return;
    }

    await this.prisma.indexerState.update({
      where: { id: existing.id },
      data: { status, error: error ?? null, lastRunAt: new Date() },
    });
  }

  private safeParseJson(raw: string) {
    try {
      return JSON.parse(raw);
    } catch {
      return { raw };
    }
  }

  private canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return "[" + value.map((item) => this.canonicalJson(item)).join(",") + "]";
    if (value && typeof value === "object") {
      const object = value as Record<string, unknown>;
      return "{" + Object.keys(object).sort().map((key) =>
        JSON.stringify(key) + ":" + this.canonicalJson(object[key]),
      ).join(",") + "}";
    }
    return JSON.stringify(value);
  }

  private async discoverWalletsFromTxs(
    tokenContract: string
  ): Promise<string[]> {
    const addresses = new Set<string>();
    const walletKeys = new Set([
      "from",
      "to",
      "recipient",
      "owner",
      "spender",
      "address",
      "new",
      "lost",
    ]);

    let pageKey: string | null | undefined;
    const limit = this.config.txScanLimit;
    const maxPages = this.config.txScanPages;

    for (let page = 0; page < maxPages; page += 1) {
      const response = await this.client
        .queryTxsByContract(tokenContract, limit, pageKey)
        .catch(() => null);

      if (!response?.tx_responses?.length) {
        break;
      }

      for (const tx of response.tx_responses) {
        const logs = tx.logs || [];
        for (const log of logs) {
          const events = log.events || [];
          for (const event of events) {
            if (event.type !== "wasm") continue;

            const attrs = event.attributes || [];
            const contractMatch = attrs.some(
              (attr) =>
                attr.key === "_contract_address" && attr.value === tokenContract
            );
            if (!contractMatch) continue;

            for (const attr of attrs) {
              if (!walletKeys.has(attr.key)) continue;
              if (!attr.value.startsWith("zig1")) continue;
              addresses.add(attr.value);
            }
          }
        }
      }

      pageKey = response.pagination?.next_key ?? null;
      if (!pageKey) {
        break;
      }
    }

    return Array.from(addresses);
  }
}
