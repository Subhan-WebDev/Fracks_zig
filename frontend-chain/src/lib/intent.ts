export type ExecuteIntent = {
  kind: "execute";
  contract: string;
  msg: Record<string, unknown>;
  label: string;
};

export type InstantiateIntent = {
  kind: "instantiate";
  codeId: number;
  msg: Record<string, unknown>;
  label: string;
};

export type ChainIntent = ExecuteIntent | InstantiateIntent;

type Input = Record<string, unknown>;
const asBoolean = (value: unknown) => value === true || String(value ?? "").toLowerCase() === "true";

const required = (input: Input, key: string) => {
  const value = String(input[key] ?? "").trim();
  if (!value) throw new Error(`Missing ${key}`);
  return value;
};

export function buildIntent(action: string, input: Input): ChainIntent {
  switch (action) {
    case "create-token":
      return {
        kind: "execute",
        contract: required(input, "factory"),
        label: "Deploy token suite",
        msg: {
          create_token: {
            reference_id: required(input, "referenceId"),
            name: required(input, "name"),
            symbol: required(input, "symbol"),
            decimals: Number(input.decimals ?? 6),
            description: String(input.description ?? ""),
            legal_owner: required(input, "legalOwner"),
            owner: input.owner ? String(input.owner) : null,
            issuer: input.issuer ? String(input.issuer) : null,
            controller: input.controller ? String(input.controller) : null,
            compliance_config: {
              agent: required(input, "complianceAgent"),
              allowed_countries: input.allowedCountries ?? null,
              max_balance_enabled: asBoolean(input.maxBalanceEnabled),
              max_balance: input.maxBalance ? String(input.maxBalance) : null,
              max_holders_enabled: asBoolean(input.maxHoldersEnabled),
              max_holders: input.maxHolders ? Number(input.maxHolders) : null,
              time_lock_enabled: asBoolean(input.timeLockEnabled),
              unlock_time: input.unlockTime ? Number(input.unlockTime) : null,
              transfer_window_enabled: asBoolean(input.transferWindowEnabled),
              transfer_window_open: asBoolean(input.transferWindowOpen),
              conditional_transfer_enabled: asBoolean(input.conditionalTransferEnabled),
            },
            metadata: input.metadata ? String(input.metadata) : null,
            initial_supply: input.initialSupply ? String(input.initialSupply) : null,
            initial_holder: input.initialHolder ? String(input.initialHolder) : null,
            minting_cap: required(input, "mintingCap"),
            claim_details: {
              claim_topics: input.claimTopics ?? [],
              issuers: input.trustedIssuers ?? [],
              issuer_claims: input.issuerClaims ?? [],
            },
          },
        },
      };
    case "update-factory-roles":
      return {
        kind: "execute",
        contract: required(input, "factory"),
        label: "Set next token roles",
        msg: { update_config: {
          token_code_id: null, ctr_code_id: null, tir_code_id: null,
          compliance_code_id: null, ir_code_id: null, identity_registry_storage: null,
          onchainid_code_id: null,
          default_owner: required(input, "owner"),
          default_issuer: required(input, "issuer"),
          default_controller: required(input, "controller"),
        }},
      };
    case "add-trusted-issuer":
      return { kind: "execute", contract: required(input, "tir"), label: "Add trusted KYC provider", msg: {
        add_issuer: { issuer: required(input, "issuer"), topics: input.topics ?? [] },
      }};
    case "register-identity":
      return { kind: "execute", contract: required(input, "identityRegistry"), label: "Register investor identity", msg: {
        register_identity: {
          wallet: required(input, "wallet"),
          identity_addr: required(input, "identityAddress"),
          country: input.country ? String(input.country) : null,
        },
      }};
    case "store-identity":
      return { kind: "execute", contract: required(input, "identityStorage"), label: "Store investor identity", msg: {
        add_identity: {
          wallet: required(input, "wallet"),
          identity: required(input, "identityAddress"),
          country: Number(input.countryCode),
        },
      }};
    case "add-claim":
      return { kind: "execute", contract: required(input, "identityAddress"), label: "Issue compliance claim", msg: {
        add_claim: {
          topic: Number(input.topic),
          issuer: required(input, "issuer"),
          data: input.data ? String(input.data) : null,
          expires_at: input.expiresAt ? Number(input.expiresAt) : null,
        },
      }};
    case "create-onchainid":
      return { kind: "instantiate", codeId: Number(input.codeId), label: `OnChainID-${required(input, "owner").slice(0, 12)}`, msg: {
        owner: required(input, "owner"),
      }};
    case "update-issuer":
      return { kind: "execute", contract: required(input, "token"), label: "Update token issuer", msg: {
        update_issuer: { issuer: required(input, "issuer") },
      }};
    case "create-asset":
      return { kind: "execute", contract: required(input, "token"), label: "Create underlying asset", msg: {
        create_asset: {
          reference_id: required(input, "referenceId"),
          description: String(input.description ?? ""),
          legal_owner: required(input, "legalOwner"),
          metadata: input.metadata ? String(input.metadata) : null,
        },
      }};
    case "issue-asset":
      return { kind: "execute", contract: required(input, "token"), label: "Request asset issuance", msg: {
        issue_asset: {
          asset_id: Number(required(input, "assetId")),
          recipient: required(input, "recipient"),
          amount: required(input, "amount"),
        },
      }};
    case "approve-issue":
      return { kind: "execute", contract: required(input, "token"), label: "Approve compliant issuance", msg: {
        approve_issue: { request_id: Number(required(input, "requestId")) },
      }};
    case "pause-token":
      return { kind: "execute", contract: required(input, "token"), label: "Pause token", msg: {
        pause: {},
      }};
    case "force-burn":
      return { kind: "execute", contract: required(input, "token"), label: "Force burn", msg: {
        force_burn: { from: required(input, "from"), amount: required(input, "amount") },
      }};
    case "request-redemption":
      return { kind: "execute", contract: required(input, "token"), label: "Request redemption", msg: {
        request_redemption: {
          asset_id: Number(required(input, "assetId")),
          amount: required(input, "amount"),
          reason: input.reason ? String(input.reason) : null,
        },
      }};
    case "cancel-redemption":
      return { kind: "execute", contract: required(input, "token"), label: "Cancel redemption", msg: {
        cancel_redemption: { request_id: Number(required(input, "requestId")) },
      }};
    case "reject-redemption":
      return { kind: "execute", contract: required(input, "token"), label: "Reject redemption", msg: {
        reject_redemption: { request_id: Number(required(input, "requestId")) },
      }};
    case "mint":
      return { kind: "execute", contract: required(input, "token"), label: "Mint compliant tokens", msg: {
        mint: { recipient: required(input, "recipient"), amount: required(input, "amount") },
      }};
    case "transfer":
      return { kind: "execute", contract: required(input, "token"), label: "Transfer compliant tokens", msg: {
        transfer: { recipient: required(input, "recipient"), amount: required(input, "amount") },
      }};
    case "set-countries":
      return { kind: "execute", contract: required(input, "compliance"), label: "Update allowed countries", msg: {
        set_allowed_countries: { countries: input.countries ?? null },
      }};
    case "bind-token":
      return { kind: "execute", contract: required(input, "compliance"), label: "Bind compliance token", msg: {
        bind_token: { token: required(input, "token") },
      }};
    case "add-module":
      return { kind: "execute", contract: required(input, "compliance"), label: "Attach compliance module", msg: {
        add_module: { module: required(input, "module"), name: required(input, "name") },
      }};
    case "set-max-holders":
      return { kind: "execute", contract: required(input, "module"), label: "Set maximum holders", msg: {
        set_max_holders: { max_holders: input.maxHolders ? Number(input.maxHolders) : null },
      }};
    case "set-unlock-time":
      return { kind: "execute", contract: required(input, "module"), label: "Set transfer unlock time", msg: {
        set_unlock_time: { unlock_time: input.unlockTime ? Number(input.unlockTime) : null },
      }};
    case "open-transfer-window":
      return { kind: "execute", contract: required(input, "module"), label: "Open transfer window", msg: {
        open_window: { closes_at: input.closesAt ? Number(input.closesAt) : null },
      }};
    case "close-transfer-window":
      return { kind: "execute", contract: required(input, "module"), label: "Close transfer window", msg: { close_window: {} }};
    case "approve-conditional-transfer":
      return { kind: "execute", contract: required(input, "module"), label: "Approve conditional transfer", msg: {
        approve_transfer: { from: required(input, "from"), to: required(input, "to"), amount: required(input, "amount") },
      }};
    case "set-max-balance":
      return { kind: "execute", contract: required(input, "module"), label: "Set maximum wallet balance", msg: {
        set_max_balance: {
          max_balance: input.maxBalance === null || input.maxBalance === undefined || String(input.maxBalance).trim() === ""
            ? null
            : String(input.maxBalance),
        },
      }};
    case "update-module-hub":
      return { kind: "execute", contract: required(input, "module"), label: "Update module compliance hub", msg: {
        update_hub: { compliance_hub: required(input, "compliance") },
      }};
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}
