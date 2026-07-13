import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ChainClient, type ChainTxResponse } from "../indexer/chain-client";
import {
  ClaimDecisionDto,
  CreateAssetApplicationDto,
  CreatePurchaseDto,
  InvestorProfileDto,
  RecordTransactionDto,
  ReviewDto,
  SubmitOnboardingDto,
} from "./dto/platform.dto";

const APP_INCLUDE = {
  issuerOrganization: true,
  providers: { include: { providerProfile: { include: { organization: true } } } },
} satisfies Prisma.AssetApplicationInclude;

@Injectable()
export class PlatformService {
  private readonly chainClient: ChainClient;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.chainClient = new ChainClient(
      this.config.get<string>("chain.restEndpoint") ||
        "https://public-zigchain-testnet-lcd.numia.xyz",
    );
  }

  private async user(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    return user;
  }

  async submitOnboarding(userId: string, dto: SubmitOnboardingDto) {
    const applicant = await this.user(userId);
    const walletAddress = dto.walletAddress.trim().toLowerCase();
    if (!/^zig1[0-9a-z]+$/.test(walletAddress)) {
      throw new BadRequestException("A valid ZigChain wallet is required");
    }
    if (applicant.walletAddress && applicant.walletAddress.toLowerCase() !== walletAddress) {
      throw new ForbiddenException("Connected wallet does not match the authenticated account");
    }
    const walletOwner = await this.prisma.user.findUnique({ where: { walletAddress } });
    if (walletOwner && walletOwner.id !== userId) {
      throw new ForbiddenException("Wallet is already bound to another account");
    }

    const profile = dto.profile as Record<string, unknown>;
    if (dto.requestedRole === "kyc_provider") {
      const topics = Array.isArray(profile.supportedTopics) ? profile.supportedTopics.map(Number) : [];
      if (!topics.length || topics.some((topic) => ![1, 2].includes(topic))) {
        throw new BadRequestException("Select at least one authorized KYC or AML claim topic");
      }
    }

    const existing = await this.prisma.onboardingRequest.findFirst({
      where: { applicantUserId: userId, requestedRole: dto.requestedRole, status: { in: ["SUBMITTED", "UNDER_REVIEW"] } },
    });
    if (existing) throw new BadRequestException("An active request for this role already exists");

    return this.prisma.$transaction(async (tx) => {
      if (!applicant.walletAddress) {
        await tx.user.update({ where: { id: userId }, data: { walletAddress } });
      }
      const organization = await tx.organization.create({
        data: { ...dto.organization, ownerUserId: userId, members: { create: { userId, roles: [dto.requestedRole] } } },
      });
      return tx.onboardingRequest.create({
        data: {
          applicantUserId: userId,
          organizationId: organization.id,
          requestedRole: dto.requestedRole,
          profile: { ...profile, walletAddress } as Prisma.InputJsonValue,
        },
        include: { organization: true, applicant: { select: { email: true, walletAddress: true } } },
      });
    });
  }

  onboardingFor(userId: string, admin: boolean) {
    return this.prisma.onboardingRequest.findMany({
      where: admin ? undefined : { applicantUserId: userId },
      include: { organization: true, applicant: { select: { email: true, walletAddress: true } } },
      orderBy: { submittedAt: "desc" },
    });
  }

  async reviewOnboarding(reviewerId: string, id: string, dto: ReviewDto) {
    const request = await this.prisma.onboardingRequest.findUnique({
      where: { id },
      include: { organization: true, applicant: true },
    });
    if (!request) throw new NotFoundException("Onboarding request not found");
    if (request.status !== "SUBMITTED" && request.status !== "UNDER_REVIEW") {
      throw new BadRequestException("This request has already been decided");
    }
    if (dto.decision === "REJECTED" && !dto.reason) {
      throw new BadRequestException("A rejection reason is required");
    }

    const requestProfile = request.profile as Record<string, unknown>;
    const requestWallet = String(request.applicant.walletAddress ?? requestProfile.walletAddress ?? "").trim().toLowerCase();
    if (["kyc_provider", "compliance_owner"].includes(request.requestedRole)) {
      if (!/^zig1[0-9a-z]+$/.test(requestWallet)) {
        throw new BadRequestException("Provider must bind a valid ZigChain wallet before approval");
      }
      const walletOwner = await this.prisma.user.findUnique({ where: { walletAddress: requestWallet } });
      if (walletOwner && walletOwner.id !== request.applicantUserId) {
        throw new ForbiddenException("Request wallet is already bound to another account");
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.onboardingRequest.update({
        where: { id },
        data: {
          status: dto.decision,
          reviewedAt: new Date(),
          reviewedByUserId: reviewerId,
          rejectionReason: dto.decision === "REJECTED" ? dto.reason : null,
        },
      });
      await tx.organization.update({
        where: { id: request.organizationId! },
        data: { status: dto.decision === "APPROVED" ? "ACTIVE" : "REJECTED" },
      });

      if (dto.decision === "APPROVED") {
        await tx.user.update({
          where: { id: request.applicantUserId },
          data: {
            roles: { push: request.requestedRole },
            roleStatus: "APPROVED",
            ...(requestWallet ? { walletAddress: requestWallet } : {}),
          },
        });
        if (["kyc_provider", "compliance_owner"].includes(request.requestedRole)) {
          if (!request.applicant.walletAddress) {
            throw new BadRequestException("Provider must bind a wallet before approval");
          }
          const profile = request.profile as Record<string, unknown>;
          await tx.providerProfile.create({
            data: {
              organizationId: request.organizationId!,
              kind: request.requestedRole === "kyc_provider" ? "KYC" : "COMPLIANCE",
              walletAddress: requestWallet,
              supportedTopics: Array.isArray(profile.supportedTopics) ? profile.supportedTopics.map(Number) : [],
              supportedCountries: Array.isArray(profile.supportedCountries) ? profile.supportedCountries.map(String) : [],
              approvedAt: new Date(),
            },
          });
        }
      }
      await tx.activityLog.create({
        data: {
          actionType: "ONBOARDING_REVIEWED",
          actorUserId: reviewerId,
          entityType: "OnboardingRequest",
          entityId: id,
          newValue: { decision: dto.decision } as Prisma.InputJsonValue,
          reason: dto.reason,
        },
      });
      return updated;
    });
  }

  providers(kind?: string) {
    return this.prisma.providerProfile.findMany({
      where: { status: "ACTIVE", ...(kind ? { kind } : {}) },
      include: { organization: true },
      orderBy: { organization: { displayName: "asc" } },
    });
  }

  async createAssetApplication(userId: string, dto: CreateAssetApplicationDto) {
    await this.assertDocumentsOwned(userId, dto.documentMetadata, "ASSET");
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: dto.issuerOrganizationId, userId } },
      include: { organization: true },
    });
    if (!membership || membership.organization.status !== "ACTIVE") {
      throw new ForbiddenException("You are not an active member of this issuer organization");
    }

    const permissioned = dto.tokenMode === "PERMISSIONED";
    const providers = await this.prisma.providerProfile.findMany({
      where: { id: { in: dto.providers.map((item) => item.providerProfileId) }, status: "ACTIVE" },
    });
    if (providers.length !== dto.providers.length) throw new BadRequestException("One or more providers are not approved");

    if (!dto.requiredClaimTopics.length || !dto.providers.length) {
      throw new BadRequestException("All tokens require at least one claim topic and an approved KYC provider");
    }
    const covered = new Set(dto.providers.flatMap((item) => item.claimTopics));
    const missing = dto.requiredClaimTopics.filter((topic) => !covered.has(topic));
    if (missing.length) throw new BadRequestException(`No approved provider assigned for topics: ${missing.join(", ")}`);
    if (permissioned) {
      if (!dto.complianceAgentWallet) throw new BadRequestException("Permissioned tokens require an approved compliance agent");
      const complianceAgent = await this.prisma.providerProfile.findFirst({
        where: { walletAddress: dto.complianceAgentWallet, kind: "COMPLIANCE", status: "ACTIVE" },
      });
      if (!complianceAgent) throw new BadRequestException("Selected compliance agent is not approved");
    }

    const normalizedCompliance = permissioned ? dto.complianceConfig : {
      agent: dto.tokenOwner,
      allowed_countries: null,
      max_balance_enabled: false,
      max_balance: null,
      max_holders_enabled: false,
      max_holders: null,
      time_lock_enabled: false,
      unlock_time: null,
      transfer_window_enabled: false,
      transfer_window_open: false,
      conditional_transfer_enabled: false,
    };

    return this.prisma.assetApplication.create({
      data: {
        applicantUserId: userId,
        issuerOrganizationId: dto.issuerOrganizationId,
        status: "DRAFT",
        tokenMode: dto.tokenMode,
        referenceId: dto.referenceId,
        name: dto.name,
        symbol: dto.symbol,
        decimals: dto.decimals,
        assetCategory: dto.assetCategory,
        description: dto.description,
        legalOwner: dto.legalOwner,
        tokenOwner: dto.tokenOwner,
        tokenIssuer: dto.tokenIssuer,
        tokenController: dto.tokenController,
        complianceAgentWallet: permissioned ? dto.complianceAgentWallet! : dto.tokenOwner,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
        documentMetadata: dto.documentMetadata as Prisma.InputJsonValue | undefined,
        requiredClaimTopics: dto.requiredClaimTopics,
        complianceConfig: normalizedCompliance as Prisma.InputJsonValue,
        initialSupply: dto.initialSupply,
        initialHolder: dto.initialHolder,
        mintingCap: dto.mintingCap,
        providers: { create: dto.providers.map((item) => ({ providerProfileId: item.providerProfileId, claimTopics: item.claimTopics })) },
      },
      include: APP_INCLUDE,
    });
  }

  async submitAsset(userId: string, id: string) {
    const application = await this.ownedAsset(userId, id);
    if (application.status !== "DRAFT" && application.status !== "CHANGES_REQUESTED") {
      throw new BadRequestException("Only a draft can be submitted");
    }
    return this.prisma.assetApplication.update({
      where: { id },
      data: { status: "SUBMITTED", submittedAt: new Date(), rejectionReason: null },
      include: APP_INCLUDE,
    });
  }

  assetApplications(userId: string, admin: boolean) {
    return this.prisma.assetApplication.findMany({
      where: admin ? undefined : { applicantUserId: userId },
      include: APP_INCLUDE,
      orderBy: { createdAt: "desc" },
    });
  }

  async reviewAsset(reviewerId: string, id: string, dto: ReviewDto) {
    const application = await this.prisma.assetApplication.findUnique({ where: { id } });
    if (!application) throw new NotFoundException("Asset application not found");
    if (application.status !== "SUBMITTED") throw new BadRequestException("Application is not awaiting review");
    if (dto.decision === "REJECTED" && !dto.reason) throw new BadRequestException("A rejection reason is required");
    return this.prisma.assetApplication.update({
      where: { id },
      data: {
        status: dto.decision === "APPROVED" ? "APPROVED_FOR_DEPLOYMENT" : "REJECTED",
        reviewedAt: new Date(),
        reviewedByUserId: reviewerId,
        rejectionReason: dto.reason,
      },
      include: APP_INCLUDE,
    });
  }

  async deploymentIntent(id: string, reconcile = true) {
    const app = await this.prisma.assetApplication.findUnique({ where: { id }, include: APP_INCLUDE });
    if (!app) throw new NotFoundException("Asset application not found");
    if (!["APPROVED_FOR_DEPLOYMENT", "DEPLOYMENT_AUTHORIZED"].includes(app.status)) {
      throw new BadRequestException("Application is not approved for deployment");
    }
    const factory = process.env.FACTORY_CONTRACT_ADDRESS || this.config.get<string>("chain.factory");
    if (!factory) throw new BadRequestException("FACTORY_CONTRACT_ADDRESS is not configured");
    if (!app.mintingCap || !/^\d+$/.test(app.mintingCap)) {
      throw new BadRequestException("Minting cap must be configured as base units before deployment");
    }
    if (app.initialSupply && !/^\d+$/.test(app.initialSupply)) {
      throw new BadRequestException("Initial supply must be base units");
    }
    if (reconcile) {
      const deployed = await this.findMatchingDeployment(
        factory,
        app.referenceId,
        app.name,
        app.symbol,
        app.reviewedAt ?? app.submittedAt ?? app.createdAt,
      );
      if (deployed) {
        await this.prisma.$transaction(async (tx) => {
          await tx.chainTransaction.upsert({
            where: { txHash: deployed.txHash },
            create: {
              txHash: deployed.txHash,
              chainId: process.env.CHAIN_ID || "zig-test-2",
              actionType: "DEPLOY_TOKEN_SUITE",
              status: "CONFIRMED",
              actorWallet: deployed.sender,
              expectedContract: factory,
              assetApplicationId: app.id,
              blockHeight: deployed.height,
              code: 0,
              confirmedAt: new Date(),
            },
            update: {},
          });
          await tx.assetApplication.update({
            where: { id: app.id },
            data: {
              status: "DEPLOYED",
              deploymentTxHash: deployed.txHash,
              deployedTokenContract: deployed.tokenContract,
              deployedFactoryAssetId: deployed.assetId,
            },
          });
        });
        return {
          status: "DEPLOYED",
          reconciled: true,
          message: "The token suite already exists on-chain and was reconciled",
        };
      }
      if (
        app.status === "DEPLOYMENT_AUTHORIZED" &&
        app.deploymentIntentAt &&
        app.deploymentIntentAt > new Date(Date.now() - 10 * 60 * 1000)
      ) {
        throw new ConflictException("Deployment is already authorized and awaiting transaction reconciliation");
      }
      const reserved = await this.prisma.assetApplication.updateMany({
        where: { id: app.id, status: { in: ["APPROVED_FOR_DEPLOYMENT", "DEPLOYMENT_AUTHORIZED"] }, deploymentTxHash: null },
        data: { status: "DEPLOYMENT_AUTHORIZED", deploymentIntentAt: new Date() },
      });
      if (reserved.count !== 1) throw new ConflictException("Deployment has already been started");
    }
    const compliance = app.complianceConfig as Record<string, unknown>;
    const common = {
      reference_id: app.referenceId,
      name: app.name,
      symbol: app.symbol,
      decimals: app.decimals,
      description: app.description,
      legal_owner: app.legalOwner,
      owner: app.tokenOwner,
      issuer: app.tokenIssuer,
      controller: app.tokenController,
      metadata: app.metadata == null
        ? null
        : typeof app.metadata === "string"
          ? app.metadata
          : JSON.stringify(app.metadata),
      initial_supply: app.initialSupply,
      initial_holder: app.initialHolder,
      minting_cap: app.mintingCap,
    };
    return {
      kind: "execute",
      contract: factory,
      label: `Deploy ${app.name} ${app.tokenMode === "STANDARD" ? "standard token" : "permissioned token suite"}`,
      workflow: { type: "asset-application", id: app.id, actionType: "DEPLOY_TOKEN_SUITE" },
      msg: {
        create_token: {
          ...common,
          compliance_config: compliance,
          claim_details: {
            claim_topics: app.requiredClaimTopics,
            issuers: app.providers.map((item) => item.providerProfile.walletAddress),
            issuer_claims: app.providers.map((item) => item.claimTopics),
          },
          activate_compliance: app.tokenMode !== "STANDARD",
        },
      },
    };
  }

  async upsertInvestor(userId: string, dto: InvestorProfileDto) {
    await this.assertDocumentsOwned(userId, dto.documentMetadata, "KYC");
    const user = await this.user(userId);
    if (user.walletAddress && user.walletAddress !== dto.walletAddress) {
      throw new ForbiddenException("Profile wallet must match the authenticated account");
    }
    return this.prisma.$transaction(async (tx) => {
      if (!user.walletAddress) await tx.user.update({ where: { id: userId }, data: { walletAddress: dto.walletAddress } });
      return tx.investorProfile.upsert({
        where: { userId },
        create: { userId, ...dto, kycProfileStatus: "SUBMITTED", address: dto.address as Prisma.InputJsonValue | undefined, documentMetadata: dto.documentMetadata as Prisma.InputJsonValue | undefined },
        update: { ...dto, kycProfileStatus: "SUBMITTED", address: dto.address as Prisma.InputJsonValue | undefined, documentMetadata: dto.documentMetadata as Prisma.InputJsonValue | undefined },
      });
    });
  }

  investor(userId: string) {
    return this.prisma.investorProfile.findUnique({ where: { userId } });
  }

  async createPurchase(userId: string, dto: CreatePurchaseDto) {
    if (!/^\d+$/.test(dto.amount) || BigInt(dto.amount) <= 0n) throw new BadRequestException("Amount must be positive base units");
    const profile = await this.prisma.investorProfile.findUnique({ where: { userId } });
    if (!profile?.onchainIdAddress) throw new BadRequestException("Create and confirm your OnChainID before requesting tokens");
    const app = await this.prisma.assetApplication.findUnique({ where: { id: dto.assetApplicationId }, include: APP_INCLUDE });
    if (!app || app.status !== "DEPLOYED") throw new BadRequestException("Token is not available for requests");
    const active = await this.prisma.purchaseRequest.findFirst({
      where: {
        investorUserId: userId,
        assetApplicationId: app.id,
        status: { notIn: ["COMPLETED", "REJECTED"] },
      },
      select: { id: true },
    });
    if (active) {
      throw new ConflictException("An active purchase request already exists for this wallet and token");
    }

    let verifiedForToken = false;
    try {
      const validators = await this.smartQuery<{ identity_registry?: string }>(app.deployedTokenContract!, { validators: {} });
      if (validators.identity_registry) {
        const verification = await this.smartQuery<{ verified: boolean }>(validators.identity_registry, { is_verified: { wallet: profile.walletAddress } });
        verifiedForToken = verification.verified === true;
      }
    } catch {
      verifiedForToken = false;
    }
    const missing = verifiedForToken ? [] : app.requiredClaimTopics;
    const assignments = new Map<number, string>();
    for (const assigned of app.providers) for (const topic of assigned.claimTopics) if (!assignments.has(topic)) assignments.set(topic, assigned.providerProfileId);
    if (missing.some((topic) => !assignments.has(topic))) throw new BadRequestException("Token has no provider for one or more missing claims");

    return this.prisma.purchaseRequest.create({
      data: {
        investorUserId: userId,
        investorProfileId: profile.id,
        assetApplicationId: app.id,
        amount: dto.amount,
        status: missing.length ? "PENDING_PROVIDER_REVIEW" : "PENDING_ISSUER_REVIEW",
        missingClaimTopics: missing,
        kycSnapshot: {
          fullLegalName: profile.fullLegalName,
          email: profile.email,
          nationality: profile.nationality,
          residentialCountry: profile.residentialCountry,
          countryCode: profile.countryCode,
          address: profile.address,
          documentMetadata: profile.documentMetadata,
        } as Prisma.InputJsonValue,
        claimReviews: {
          create: missing.map((topic) => ({ topic, providerProfileId: assignments.get(topic)! })),
        },
      },
      include: { assetApplication: true, claimReviews: { include: { providerProfile: { include: { organization: true } } } } },
    });
  }

  purchases(userId: string, roles: string[]) {
    if (roles.includes("admin") || roles.includes("platform_owner")) {
      return this.prisma.purchaseRequest.findMany({ include: { investorProfile: true, assetApplication: true, claimReviews: true }, orderBy: { submittedAt: "desc" } });
    }
    if (roles.includes("token_issuer")) {
      return this.prisma.purchaseRequest.findMany({
        where: { assetApplication: { issuerOrganization: { members: { some: { userId } } } } },
        include: { investorProfile: true, assetApplication: true, claimReviews: true },
        orderBy: { submittedAt: "desc" },
      });
    }
    return this.prisma.purchaseRequest.findMany({ where: { investorUserId: userId }, include: { assetApplication: true, claimReviews: true }, orderBy: { submittedAt: "desc" } });
  }

  async providerTasks(userId: string) {
    const user = await this.user(userId);
    if (!user.walletAddress) return [];
    return this.prisma.claimReviewTask.findMany({
      where: { providerProfile: { walletAddress: user.walletAddress }, status: { in: ["PENDING", "AWAITING_CHAIN"] } },
      include: { purchaseRequest: { include: { investorProfile: true, assetApplication: true } }, providerProfile: true },
      orderBy: { createdAt: "asc" },
    });
  }

  async decideClaim(userId: string, taskId: string, dto: ClaimDecisionDto) {
    const user = await this.user(userId);
    const task = await this.prisma.claimReviewTask.findUnique({
      where: { id: taskId },
      include: { providerProfile: true, purchaseRequest: { include: { investorProfile: true } } },
    });
    if (!task) throw new NotFoundException("Claim task not found");
    if (task.providerProfile.walletAddress !== user.walletAddress) throw new ForbiddenException("Task is assigned to another provider");
    if (!["PENDING", "AWAITING_CHAIN"].includes(task.status)) {
      throw new BadRequestException("Task has already been completed or rejected");
    }
    if (dto.decision === "APPROVED" && task.status === "AWAITING_CHAIN") {
      const claims = await this.smartQuery<Array<{
        issuer: string;
        data?: string | null;
        issued_at: number;
        revoked: boolean;
      }>>(task.purchaseRequest.investorProfile.onchainIdAddress!, {
        claims_by_topic: { topic: task.topic },
      }).catch(() => []);
      const reviewedAt = task.reviewedAt ? Math.floor(task.reviewedAt.getTime() / 1000) : 0;
      const matching = claims.some((claim) =>
        !claim.revoked &&
        claim.issuer.toLowerCase() === user.walletAddress!.toLowerCase() &&
        claim.data === task.evidenceReference &&
        claim.issued_at >= reviewedAt - 60,
      );
      if (matching) {
        await this.prisma.$transaction(async (tx) => {
          await tx.claimReviewTask.update({
            where: { id: task.id },
            data: { status: "APPROVED", rejectionReason: null },
          });
          const remaining = await tx.claimReviewTask.count({
            where: { purchaseRequestId: task.purchaseRequestId, id: { not: task.id }, status: { not: "APPROVED" } },
          });
          if (remaining === 0) {
            await tx.purchaseRequest.update({
              where: { id: task.purchaseRequestId },
              data: { status: "PENDING_ISSUER_REVIEW" },
            });
          }
        });
        return { status: "APPROVED", reconciled: true };
      }
      return {
        kind: "execute",
        contract: task.purchaseRequest.investorProfile.onchainIdAddress,
        label: `Issue claim topic ${task.topic}`,
        workflow: { type: "claim-review", id: task.id, purchaseRequestId: task.purchaseRequestId, actionType: "ISSUE_CLAIM" },
        msg: {
          add_claim: {
            topic: task.topic,
            issuer: user.walletAddress,
            data: task.evidenceReference,
            expires_at: task.expiresAt ? Math.floor(task.expiresAt.getTime() / 1000) : null,
          },
        },
      };
    }
    if (dto.decision === "REJECTED") {
      if (task.status === "AWAITING_CHAIN") {
        throw new BadRequestException("Task is awaiting chain confirmation; retry approval instead of rejecting it");
      }
      await this.prisma.$transaction([
        this.prisma.claimReviewTask.update({ where: { id: taskId }, data: { status: "REJECTED", reviewedByUserId: userId, reviewedAt: new Date(), rejectionReason: dto.reason } }),
        this.prisma.purchaseRequest.update({ where: { id: task.purchaseRequestId }, data: { status: "REJECTED", rejectionReason: dto.reason } }),
      ]);
      return { status: "REJECTED" };
    }
    if (!dto.evidenceReference) throw new BadRequestException("Evidence reference is required");
    await this.prisma.claimReviewTask.update({
      where: { id: taskId },
      data: { status: "AWAITING_CHAIN", reviewedByUserId: userId, reviewedAt: new Date(), evidenceReference: dto.evidenceReference, expiresAt: dto.expiresAt ? new Date(dto.expiresAt * 1000) : null },
    });
    return {
      kind: "execute",
      contract: task.purchaseRequest.investorProfile.onchainIdAddress,
      label: `Issue claim topic ${task.topic}`,
      workflow: { type: "claim-review", id: task.id, purchaseRequestId: task.purchaseRequestId, actionType: "ISSUE_CLAIM" },
      msg: { add_claim: { topic: task.topic, issuer: user.walletAddress, data: dto.evidenceReference, expires_at: dto.expiresAt ?? null } },
    };
  }

  async issuerIntent(userId: string, purchaseId: string, action: "REGISTER_IDENTITY" | "MINT") {
    const request = await this.prisma.purchaseRequest.findUnique({
      where: { id: purchaseId },
      include: { investorProfile: true, assetApplication: { include: { issuerOrganization: { include: { members: true } } } } },
    });
    if (!request) throw new NotFoundException("Purchase request not found");
    if (!request.assetApplication.issuerOrganization.members.some((member) => member.userId === userId)) {
      throw new ForbiddenException("Request belongs to another issuer");
    }
    if (request.status !== "PENDING_ISSUER_REVIEW" && request.status !== "IDENTITY_REGISTERED") {
      throw new BadRequestException("Request is not ready for issuer action");
    }
    if (action === "REGISTER_IDENTITY") {
      const validators = await this.smartQuery<{ identity_registry?: string }>(
        request.assetApplication.deployedTokenContract!,
        { validators: {} },
      );
      const identityRegistry = String(validators.identity_registry ?? "");
      if (!identityRegistry) throw new BadRequestException("Token did not return an Identity Registry");
      const registered = await this.smartQuery<{
        identity_addr?: string | null;
        country?: string | null;
      }>(identityRegistry, {
        identity: { wallet: request.investorProfile.walletAddress },
      }).catch(() => null);
      if (
        registered?.identity_addr === request.investorProfile.onchainIdAddress &&
        String(registered.country ?? "") === String(request.investorProfile.countryCode ?? "")
      ) {
        await this.prisma.purchaseRequest.update({
          where: { id: request.id },
          data: { status: "IDENTITY_REGISTERED" },
        });
        return {
          status: "IDENTITY_REGISTERED",
          reconciled: true,
          message: "The investor registration already exists on-chain and was reconciled",
        };
      }
      return {
        kind: "execute", contract: identityRegistry, label: "Register investor in token Identity Registry",
        workflow: { type: "purchase-request", id: request.id, actionType: "REGISTER_IDENTITY" },
        msg: { register_identity: { wallet: request.investorProfile.walletAddress, identity_addr: request.investorProfile.onchainIdAddress, country: request.investorProfile.countryCode } },
      };
    }
    if (request.status !== "IDENTITY_REGISTERED") throw new BadRequestException("Identity must be confirmed before minting");
    const token = request.assetApplication.deployedTokenContract!;
    const previousMint = await this.findMatchingMint(
      token,
      userId,
      request.investorProfile.walletAddress,
      request.amount,
      request.submittedAt,
    );
    if (previousMint) {
      await this.prisma.$transaction(async (tx) => {
        await tx.chainTransaction.upsert({
          where: { txHash: previousMint.txHash },
          create: {
            txHash: previousMint.txHash,
            chainId: process.env.CHAIN_ID || "zig-test-2",
            actionType: "MINT",
            status: "CONFIRMED",
            actorWallet: previousMint.sender,
            expectedContract: token,
            expectedMessage: {
              mint: { recipient: request.investorProfile.walletAddress, amount: request.amount },
            },
            purchaseRequestId: request.id,
            blockHeight: previousMint.height,
            code: 0,
            confirmedAt: new Date(),
          },
          update: {},
        });
        await tx.purchaseRequest.update({
          where: { id: request.id },
          data: { status: "COMPLETED", mintTxHash: previousMint.txHash },
        });
      });
      return {
        status: "COMPLETED",
        reconciled: true,
        message: "A matching successful mint was found on-chain and the request was completed",
      };
    }
    const balance = await this.smartQuery<{ balance?: string }>(token, {
      balance: { address: request.investorProfile.walletAddress },
    });
    const balanceBefore = String(balance.balance ?? "0");
    const reserved = await this.prisma.purchaseRequest.updateMany({
      where: { id: request.id, status: "IDENTITY_REGISTERED", mintTxHash: null },
      data: { status: "MINT_PENDING", mintBalanceBefore: balanceBefore, mintIntentAt: new Date() },
    });
    if (reserved.count !== 1) {
      throw new ConflictException("Minting has already been started for this request");
    }
    return {
      kind: "execute", contract: token, label: "Mint allocated tokens",
      workflow: { type: "purchase-request", id: request.id, actionType: "MINT" },
      msg: { mint: { recipient: request.investorProfile.walletAddress, amount: request.amount } },
    };
  }

  async recordTransaction(userId: string, dto: RecordTransactionDto) {
    const user = await this.user(userId);
    if (!user.walletAddress || user.walletAddress.toLowerCase() !== dto.actorWallet.toLowerCase()) {
      throw new ForbiddenException("Transaction actor must match the authenticated account wallet");
    }
    const existing = await this.prisma.chainTransaction.findUnique({ where: { txHash: dto.txHash.toUpperCase() } });
    if (existing) {
      if (existing.actorWallet.toLowerCase() !== user.walletAddress.toLowerCase()) throw new ForbiddenException("Transaction already belongs to another wallet");
      return existing.status === "PENDING" ? this.confirmTransaction(existing.id) : existing;
    }
    const expected = await this.resolveExpectedTransaction(userId, dto);
    const recorded = await this.prisma.$transaction(async (tx) => {
      const recorded = await tx.chainTransaction.create({
        data: {
          txHash: dto.txHash.toUpperCase(),
          chainId: process.env.CHAIN_ID || "zig-test-2",
          actionType: dto.actionType, actorWallet: dto.actorWallet,
          expectedContract: expected.contract,
          expectedMessage: expected.msg as Prisma.InputJsonValue,
          assetApplicationId: expected.assetApplicationId,
          purchaseRequestId: expected.purchaseRequestId,
        },
      });
      if (dto.actionType === "DEPLOY_TOKEN_SUITE" && expected.assetApplicationId) {
        await tx.assetApplication.update({
          where: { id: expected.assetApplicationId },
          data: { status: "DEPLOYMENT_PENDING", deploymentTxHash: dto.txHash.toUpperCase() },
        });
      }
      return recorded;
    });
    return this.confirmTransaction(recorded.id);
  }

  async releaseMint(userId: string, purchaseId: string) {
    const request = await this.prisma.purchaseRequest.findUnique({
      where: { id: purchaseId },
      include: {
        investorProfile: true,
        assetApplication: { include: { issuerOrganization: { include: { members: true } } } },
      },
    });
    if (!request || !request.assetApplication.issuerOrganization.members.some((member) => member.userId === userId)) {
      throw new ForbiddenException("Purchase request belongs to another issuer");
    }
    if (request.status !== "MINT_PENDING" || request.mintBalanceBefore == null) {
      return request;
    }
    const tracked = await this.prisma.chainTransaction.findFirst({
      where: { purchaseRequestId: request.id, actionType: "MINT", status: { in: ["PENDING", "CONFIRMED"] } },
      select: { id: true },
    });
    if (tracked) throw new ConflictException("A mint transaction is already being confirmed");
    const balance = await this.smartQuery<{ balance?: string }>(
      request.assetApplication.deployedTokenContract!,
      { balance: { address: request.investorProfile.walletAddress } },
    );
    if (String(balance.balance ?? "0") !== request.mintBalanceBefore) {
      throw new ConflictException("Wallet balance changed after mint authorization; reconcile the transaction hash before retrying");
    }
    return this.prisma.purchaseRequest.update({
      where: { id: purchaseId },
      data: { status: "IDENTITY_REGISTERED", mintBalanceBefore: null, mintIntentAt: null },
    });
  }

  async releaseDeployment(applicationId: string) {
    const application = await this.prisma.assetApplication.findUnique({ where: { id: applicationId } });
    if (!application) throw new NotFoundException("Asset application not found");
    if (application.status !== "DEPLOYMENT_AUTHORIZED") return application;
    const tracked = await this.prisma.chainTransaction.findFirst({
      where: {
        assetApplicationId: application.id,
        actionType: "DEPLOY_TOKEN_SUITE",
        status: { in: ["PENDING", "CONFIRMED"] },
      },
      select: { id: true },
    });
    if (tracked) throw new ConflictException("A deployment transaction is already being confirmed");
    return this.prisma.assetApplication.update({
      where: { id: application.id },
      data: { status: "APPROVED_FOR_DEPLOYMENT", deploymentIntentAt: null },
    });
  }

  private async resolveExpectedTransaction(userId: string, dto: RecordTransactionDto) {
    const user = await this.user(userId);
    if (dto.workflowType === "asset-application" && dto.actionType === "DEPLOY_TOKEN_SUITE") {
      if (!user.roles.some((role) => ["admin", "platform_owner"].includes(role))) {
        throw new ForbiddenException("Only the platform owner may record deployments");
      }
      const intent = await this.deploymentIntent(dto.workflowId, false);
      if (!("kind" in intent)) throw new BadRequestException("Deployment is already reconciled");
      return { contract: intent.contract, msg: intent.msg, assetApplicationId: dto.workflowId };
    }
    if (dto.workflowType === "claim-review" && dto.actionType === "ISSUE_CLAIM") {
      const task = await this.prisma.claimReviewTask.findUnique({
        where: { id: dto.workflowId },
        include: { providerProfile: true, purchaseRequest: { include: { investorProfile: true } } },
      });
      if (!task || task.providerProfile.walletAddress.toLowerCase() !== dto.actorWallet.toLowerCase()) {
        throw new ForbiddenException("Claim task is not assigned to this wallet");
      }
      if (task.status !== "AWAITING_CHAIN" || !task.evidenceReference) {
        throw new BadRequestException("Claim task is not awaiting this transaction");
      }
      return {
        contract: task.purchaseRequest.investorProfile.onchainIdAddress!,
        msg: {
          add_claim: {
            topic: task.topic,
            issuer: task.providerProfile.walletAddress,
            data: task.evidenceReference,
            expires_at: task.expiresAt ? Math.floor(task.expiresAt.getTime() / 1000) : null,
          },
        },
        purchaseRequestId: task.purchaseRequestId,
      };
    }
    if (dto.workflowType === "purchase-request" && ["REGISTER_IDENTITY", "MINT"].includes(dto.actionType)) {
      const request = await this.prisma.purchaseRequest.findUnique({
        where: { id: dto.workflowId },
        include: {
          investorProfile: true,
          assetApplication: { include: { issuerOrganization: { include: { members: true } } } },
        },
      });
      if (!request || !request.assetApplication.issuerOrganization.members.some((member) => member.userId === userId)) {
        throw new ForbiddenException("Purchase request belongs to another issuer");
      }
      if (dto.actionType === "MINT") {
        if (request.status !== "MINT_PENDING" || request.mintTxHash) {
          throw new ConflictException("This allocation is not awaiting a mint transaction");
        }
        return {
          contract: request.assetApplication.deployedTokenContract!,
          msg: { mint: { recipient: request.investorProfile.walletAddress, amount: request.amount } },
          purchaseRequestId: request.id,
        };
      }
      const validators = await this.smartQuery<{ identity_registry?: string }>(
        request.assetApplication.deployedTokenContract!,
        { validators: {} },
      );
      return {
        contract: String(validators.identity_registry ?? ""),
        msg: {
          register_identity: {
            wallet: request.investorProfile.walletAddress,
            identity_addr: request.investorProfile.onchainIdAddress,
            country: request.investorProfile.countryCode,
          },
        },
        purchaseRequestId: request.id,
      };
    }
    throw new BadRequestException("Transaction workflow does not match the requested action");
  }

  private async confirmTransaction(id: string) {
    const record = await this.prisma.chainTransaction.findUnique({ where: { id } });
    if (!record || record.status !== "PENDING") return record;
    let chainTx: ChainTxResponse | null = null;
    for (let attempt = 0; attempt < 3 && !chainTx; attempt += 1) {
      chainTx = await this.chainClient.queryTx(record.txHash).catch(() => null);
      if (!chainTx && attempt < 2) await new Promise((resolve) => setTimeout(resolve, 500));
    }
    if (!chainTx?.height || chainTx.code === undefined) return record;
    const events = (chainTx.logs ?? []).flatMap((log) => log.events ?? []);
    const allEvents = events.length ? events : Array.from(chainTx.events ?? []);
    const attributes = allEvents.flatMap((event) => event.attributes);
    const actionNames: Record<string, string> = {
      DEPLOY_TOKEN_SUITE: "create_token",
      ISSUE_CLAIM: "add_claim",
      REGISTER_IDENTITY: "register_identity",
      MINT: "mint",
    };
    const matchesContract = attributes.some((attribute) =>
      attribute.key === "_contract_address" && attribute.value === record.expectedContract,
    );
    const matchesActor = attributes.some((attribute) =>
      ["sender", "operator"].includes(attribute.key) &&
      attribute.value.toLowerCase() === record.actorWallet.toLowerCase(),
    );
    const matchesAction = attributes.some((attribute) =>
      ["action", "method"].includes(attribute.key) && attribute.value === actionNames[record.actionType],
    );
    const expected = (record.expectedMessage ?? {}) as Record<string, any>;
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
    const mint = expected.mint as { recipient?: string; amount?: string } | undefined;
    const matchesMint = !mint || (
      attributes.some((attribute) => ["to", "recipient"].includes(attribute.key) && attribute.value === mint.recipient) &&
      attributes.some((attribute) => attribute.key === "amount" && attribute.value === mint.amount)
    );
    const validationError = !exactExecute ? "Confirmed transaction message did not exactly match the server-authorized action"
      : !matchesContract ? "Confirmed transaction executed a different contract"
      : !matchesActor ? "Confirmed transaction sender did not match the authenticated wallet"
      : !matchesAction ? "Confirmed transaction did not contain the expected action"
      : !matchesMint ? "Confirmed mint recipient or amount did not match the allocation" : null;
    const successful = Number(chainTx.code) === 0 && !validationError;
    const flattened = allEvents.map((event, eventIndex) => ({
      eventIndex,
      eventType: event.type,
      contractAddress: event.attributes.find((attribute) => attribute.key === "_contract_address")?.value,
      attributes: event.attributes,
    }));

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.chainTransaction.update({
        where: { id: record.id },
        data: {
          status: successful ? "CONFIRMED" : "FAILED",
          blockHeight: Number(chainTx!.height),
          code: Number(chainTx!.code),
          rawLog: chainTx!.raw_log || validationError,
          confirmedAt: new Date(),
          events: { createMany: { data: flattened, skipDuplicates: true } },
        },
      });
      if (!successful) {
        if (record.actionType === "MINT" && record.purchaseRequestId) {
          await tx.purchaseRequest.update({
            where: { id: record.purchaseRequestId },
            data: { status: "IDENTITY_REGISTERED", mintBalanceBefore: null, mintIntentAt: null },
          });
        }
        if (record.actionType === "DEPLOY_TOKEN_SUITE" && record.assetApplicationId) {
          await tx.assetApplication.update({
            where: { id: record.assetApplicationId },
            data: { status: "APPROVED_FOR_DEPLOYMENT", deploymentTxHash: null },
          });
        }
        return updated;
      }
      if (record.actionType === "MINT" && record.purchaseRequestId) {
        await tx.purchaseRequest.update({
          where: { id: record.purchaseRequestId },
          data: { status: "COMPLETED", mintTxHash: record.txHash },
        });
      }
      if (record.actionType === "REGISTER_IDENTITY" && record.purchaseRequestId) {
        await tx.purchaseRequest.update({
          where: { id: record.purchaseRequestId },
          data: { status: "IDENTITY_REGISTERED", identityTxHash: record.txHash },
        });
      }
      if (record.actionType === "ISSUE_CLAIM" && record.purchaseRequestId) {
        const topic = Number(((record.expectedMessage ?? {}) as any)?.add_claim?.topic);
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
      if (record.actionType === "DEPLOY_TOKEN_SUITE" && record.assetApplicationId) {
        const tokenContract =
          attributes.find((attribute) => attribute.key === "suite_ready")?.value ??
          attributes.find((attribute) => ["token", "token_contract"].includes(attribute.key))?.value;
        const assetId = attributes.find((attribute) => attribute.key === "asset_id")?.value;
        await tx.assetApplication.update({
          where: { id: record.assetApplicationId },
          data: {
            status: "DEPLOYED",
            deploymentTxHash: record.txHash,
            deployedTokenContract: tokenContract,
            deployedFactoryAssetId: assetId ? Number(assetId) : undefined,
          },
        });
      }
      return updated;
    });
  }

  private async findMatchingMint(
    contract: string,
    userId: string,
    recipient: string,
    amount: string,
    submittedAt: Date,
  ) {
    const user = await this.user(userId);
    if (!user.walletAddress) return null;
    const result = await this.chainClient.queryRecentTxsByContract(contract).catch(() => null);
    if (!result) return null;
    for (let index = 0; index < (result.txs?.length ?? 0); index += 1) {
      const response = result.tx_responses?.[index];
      if (!response || Number(response.code) !== 0 || !response.txhash) continue;
      if (response.timestamp) {
        const timestamp = new Date(response.timestamp);
        if (!Number.isNaN(timestamp.getTime()) && timestamp < new Date(submittedAt.getTime() - 60_000)) continue;
      }
      for (const message of result.txs?.[index]?.body?.messages ?? []) {
        if (message.contract !== contract || message.sender?.toLowerCase() !== user.walletAddress.toLowerCase()) continue;
        let execute: Record<string, any> | null = null;
        try {
          execute = typeof message.msg === "string"
            ? JSON.parse(Buffer.from(message.msg, "base64").toString("utf8"))
            : (message.msg as Record<string, any>);
        } catch {
          execute = null;
        }
        if (
          execute?.mint?.recipient === recipient &&
          String(execute.mint.amount) === amount
        ) {
          return {
            txHash: response.txhash.toUpperCase(),
            sender: message.sender,
            height: Number(response.height),
          };
        }
      }
    }
    return null;
  }

  private async findMatchingDeployment(
    factory: string,
    referenceId: string,
    name: string,
    symbol: string,
    since: Date,
  ) {
    const configuredWallet = (
      this.config.get<string>("PLATFORM_ADMIN_WALLET") ||
      process.env.PLATFORM_ADMIN_WALLET ||
      ""
    ).toLowerCase();
    if (!configuredWallet) return null;
    const result = await this.chainClient.queryRecentTxsByContract(factory).catch(() => null);
    if (!result) return null;
    for (let index = 0; index < (result.txs?.length ?? 0); index += 1) {
      const response = result.tx_responses?.[index];
      if (!response || Number(response.code) !== 0 || !response.txhash) continue;
      if (response.timestamp) {
        const timestamp = new Date(response.timestamp);
        if (!Number.isNaN(timestamp.getTime()) && timestamp < new Date(since.getTime() - 60_000)) continue;
      }
      for (const message of result.txs?.[index]?.body?.messages ?? []) {
        if (message.contract !== factory || message.sender?.toLowerCase() !== configuredWallet) continue;
        let execute: Record<string, any> | null = null;
        try {
          execute = typeof message.msg === "string"
            ? JSON.parse(Buffer.from(message.msg, "base64").toString("utf8"))
            : (message.msg as Record<string, any>);
        } catch {
          execute = null;
        }
        const create = execute?.create_token;
        if (create?.reference_id !== referenceId || create?.name !== name || create?.symbol !== symbol) continue;
        const attributes = [
          ...(response.logs ?? []).flatMap((log) => log.events ?? []),
          ...(response.events ?? []),
        ].flatMap((event) => event.attributes);
        const tokenContract =
          attributes.find((attribute) => attribute.key === "suite_ready")?.value ??
          attributes.find((attribute) => ["token", "token_contract"].includes(attribute.key))?.value;
        const assetId = attributes.find((attribute) => attribute.key === "asset_id")?.value;
        if (!tokenContract) continue;
        return {
          txHash: response.txhash.toUpperCase(),
          sender: message.sender,
          height: Number(response.height),
          tokenContract,
          assetId: assetId ? Number(assetId) : undefined,
        };
      }
    }
    return null;
  }

  async complianceAssets(userId: string) {
    const user = await this.user(userId);
    if (!user.walletAddress) return [];
    return this.prisma.assetApplication.findMany({
      where: { complianceAgentWallet: user.walletAddress, status: "DEPLOYED" },
      include: APP_INCLUDE,
      orderBy: { updatedAt: "desc" },
    });
  }

  marketplace() {
    return this.prisma.assetApplication.findMany({
      where: { status: "DEPLOYED", deployedTokenContract: { not: null } },
      include: APP_INCLUDE,
      orderBy: { updatedAt: "desc" },
    });
  }

  async marketplaceItem(id: string) {
    const factoryAssetId = /^\d+$/.test(id) ? Number(id) : undefined;
    const application = await this.prisma.assetApplication.findFirst({
      where: {
        status: "DEPLOYED",
        OR: [
          { id },
          { deployedTokenContract: id },
          ...(factoryAssetId === undefined ? [] : [{ deployedFactoryAssetId: factoryAssetId }]),
        ],
      },
      include: APP_INCLUDE,
    });
    if (!application) throw new NotFoundException("Deployed asset not found");
    const indexedAsset = application.deployedTokenContract
      ? await this.prisma.asset.findUnique({ where: { tokenContract: application.deployedTokenContract } })
      : null;
    return { ...application, indexedAsset };
  }

  private async smartQuery<T>(contract: string, query: Record<string, unknown>): Promise<T> {
    const rawEndpoint =
      this.config.get<string>("chain.restEndpoint") ||
      "https://public-zigchain-testnet-lcd.numia.xyz";
    const endpoint = rawEndpoint.endsWith("/") ? rawEndpoint.slice(0, -1) : rawEndpoint;
    const encoded = Buffer.from(JSON.stringify(query)).toString("base64");
    const url = endpoint + "/cosmwasm/wasm/v1/contract/" + contract + "/smart/" + encoded;
    const response = await fetch(url);
    if (!response.ok) throw new Error("Smart query failed (" + response.status + ")");
    const json = await response.json() as T | { data?: T };
    return (json as { data?: T }).data ?? (json as T);
  }
  private async assertDocumentsOwned(userId: string, metadata: Record<string, unknown> | undefined, scope: "KYC" | "ASSET") {
    const documents = Array.isArray(metadata?.documents) ? metadata.documents as Array<Record<string, unknown>> : [];
    const ids = documents.map((document) => String(document.id || "")).filter(Boolean);
    if (!ids.length) return;
    const count = await this.prisma.platformDocument.count({
      where: { id: { in: ids }, ownerUserId: userId, scope },
    });
    if (count !== new Set(ids).size) {
      throw new ForbiddenException("One or more uploaded documents do not belong to this account");
    }
  }

  private async ownedAsset(userId: string, id: string) {
    const app = await this.prisma.assetApplication.findUnique({ where: { id }, include: APP_INCLUDE });
    if (!app) throw new NotFoundException("Asset application not found");
    if (app.applicantUserId !== userId) throw new ForbiddenException("Asset application belongs to another issuer");
    return app;
  }

  private canonicalJson(value: unknown): string {
    if (Array.isArray(value)) {
      return "[" + value.map((item) => this.canonicalJson(item)).join(",") + "]";
    }
    if (value && typeof value === "object") {
      const object = value as Record<string, unknown>;
      return "{" + Object.keys(object).sort().map((key) =>
        JSON.stringify(key) + ":" + this.canonicalJson(object[key]),
      ).join(",") + "}";
    }
    return JSON.stringify(value);
  }
}
