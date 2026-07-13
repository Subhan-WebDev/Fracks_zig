const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { SigningCosmWasmClient } = require("@cosmjs/cosmwasm-stargate");
const { DirectSecp256k1HdWallet } = require("@cosmjs/proto-signing");
const { GasPrice } = require("./node_modules/@cosmjs/cosmwasm/node_modules/@cosmjs/stargate");

const ROOT = __dirname;
const WALLET_PATH = path.join(ROOT, "wallet.json");
const WASM_DIR = path.join(ROOT, "contracts", "target", "wasm32-unknown-unknown", "release");
const OUTPUT_PATH = path.join(ROOT, "deployment-fresh.json");
const FRONTEND_ENV = path.join(ROOT, "frontend-chain", ".env");

const CONTRACT_FILES = {
  claimTopics: "claim_topics_registry_cw.wasm",
  trustedIssuers: "trusted_issuers_registry_cw.wasm",
  identityStorage: "identity_registry_storage_cw.wasm",
  identityRegistry: "identity_registry_cw.wasm",
  compliance: "compliance_contract_cw.wasm",
  token: "cw3643_token.wasm",
  factory: "trex_factory.wasm",
  onchainid: "onchainid_cw.wasm",
  maxBalanceModule: "max_balance_module.wasm",
  maxHoldersModule: "max_holders_module.wasm",
  timeLockModule: "time_lock_module.wasm",
  transferWindowModule: "transfer_window_module.wasm",
  conditionalTransferModule: "conditional_transfer_module.wasm",
};

function save(state) {
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(state, null, 2) + "\n", "utf8");
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function updateFrontendEnv(state) {
  const values = {
    NEXT_PUBLIC_CHAIN_ID: state.network.chainId,
    NEXT_PUBLIC_RPC_ENDPOINT: state.network.rpcEndpoint,
    NEXT_PUBLIC_DENOM: state.network.denom,
    NEXT_PUBLIC_FACTORY_ADDRESS: state.addresses.factory,
    NEXT_PUBLIC_IDENTITY_STORAGE_ADDRESS: state.addresses.identityStorage,
    NEXT_PUBLIC_ONCHAINID_CODE_ID: String(state.codeIds.onchainid),
  };
  const existing = fs.existsSync(FRONTEND_ENV) ? fs.readFileSync(FRONTEND_ENV, "utf8") : "";
  const lines = existing.split(/\r?\n/).filter(Boolean);
  const seen = new Set();
  const updated = lines.map((line) => {
    const index = line.indexOf("=");
    if (index < 1) return line;
    const key = line.slice(0, index);
    if (!(key in values)) return line;
    seen.add(key);
    return key + "=" + values[key];
  });
  for (const [key, value] of Object.entries(values)) {
    if (!seen.has(key)) updated.push(key + "=" + value);
  }
  fs.writeFileSync(FRONTEND_ENV, updated.join("\n") + "\n", "utf8");
}

function contractWrapperFiles() {
  const result = {};
  for (const [key, filename] of Object.entries(CONTRACT_FILES)) {
    const file = path.join(WASM_DIR, filename);
    if (!fs.existsSync(file)) throw new Error("Missing fresh Wasm artifact: " + file);
    result[key] = { filename, file, sha256: sha256(file), bytes: fs.statSync(file).size };
  }
  return result;
}

async function main() {
  if (!fs.existsSync(WALLET_PATH)) throw new Error("wallet.json is missing");
  const config = JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
  if (!config.mnemonic || config.mnemonic.trim().split(/\s+/).length < 12) {
    throw new Error("wallet.json does not contain a valid mnemonic");
  }

  const artifacts = contractWrapperFiles();
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(config.mnemonic, {
    prefix: config.prefix || "zig",
  });
  const [account] = await wallet.getAccounts();
  const owner = account.address;
  const denom = config.denom || "uzig";
  const client = await SigningCosmWasmClient.connectWithSigner(
    config.rpcEndpoint,
    wallet,
    { gasPrice: GasPrice.fromString(config.gasPrice || "0.025uzig") },
  );
  const balance = await client.getBalance(owner, denom);

  console.log("Network:", config.chainId);
  console.log("RPC:", config.rpcEndpoint);
  console.log("Deployment address:", owner);
  console.log("Balance:", balance.amount, denom);
  console.log("Fresh Wasm artifacts:", Object.keys(artifacts).length);

  if (process.argv.includes("--preflight")) return;
  if (balance.amount === "0") throw new Error("Deployment wallet has zero balance");
  if (fs.existsSync(OUTPUT_PATH) && !process.argv.includes("--resume")) {
    throw new Error("deployment-fresh.json already exists; use --resume or archive it first");
  }

  const state = fs.existsSync(OUTPUT_PATH)
    ? JSON.parse(fs.readFileSync(OUTPUT_PATH, "utf8"))
    : {
        createdAt: new Date().toISOString(),
        network: {
          chainId: config.chainId,
          rpcEndpoint: config.rpcEndpoint,
          denom,
        },
        deployer: owner,
        artifacts,
        codeIds: {},
        addresses: {},
        transactions: {},
        verification: {},
      };

  for (const [key, artifact] of Object.entries(artifacts)) {
    if (state.codeIds[key]) continue;
    console.log("Uploading", artifact.filename);
    const result = await client.upload(owner, fs.readFileSync(artifact.file), "auto", "fresh security repair upload");
    state.codeIds[key] = result.codeId;
    state.transactions["upload_" + key] = result.transactionHash;
    save(state);
    console.log("  code ID", result.codeId);
  }

  if (!state.addresses.identityStorage) {
    const result = await client.instantiate(
      owner,
      state.codeIds.identityStorage,
      { owner },
      "Fresh shared identity registry storage",
      "auto",
      { admin: owner },
    );
    state.addresses.identityStorage = result.contractAddress;
    state.transactions.instantiateIdentityStorage = result.transactionHash;
    save(state);
  }

  if (!state.addresses.factory) {
    const result = await client.instantiate(
      owner,
      state.codeIds.factory,
      {
        token_code_id: state.codeIds.token,
        ctr_code_id: state.codeIds.claimTopics,
        tir_code_id: state.codeIds.trustedIssuers,
        compliance_code_id: state.codeIds.compliance,
        ir_code_id: state.codeIds.identityRegistry,
        identity_registry_storage: state.addresses.identityStorage,
        onchainid_code_id: state.codeIds.onchainid,
        max_balance_module_code_id: state.codeIds.maxBalanceModule,
        max_holders_module_code_id: state.codeIds.maxHoldersModule,
        time_lock_module_code_id: state.codeIds.timeLockModule,
        transfer_window_module_code_id: state.codeIds.transferWindowModule,
        conditional_transfer_module_code_id: state.codeIds.conditionalTransferModule,
        default_owner: owner,
        default_issuer: owner,
        default_controller: owner,
      },
      "Fresh TREX factory",
      "auto",
      { admin: owner },
    );
    state.addresses.factory = result.contractAddress;
    state.transactions.instantiateFactory = result.transactionHash;
    save(state);
  }

  if (!state.transactions.createTokenSuite) {
    const result = await client.execute(
      owner,
      state.addresses.factory,
      {
        create_token: {
          reference_id: "FRESH-TEST-ASSET-001",
          name: "Fresh Test Asset",
          symbol: "FTA",
          decimals: 6,
          description: "Fresh end-to-end repaired CW-3643 test asset",
          legal_owner: owner,
          owner,
          issuer: owner,
          controller: owner,
          compliance_config: {
            agent: owner,
            allowed_countries: ["586"],
            max_balance_enabled: true,
            max_balance: "1000000",
            max_holders_enabled: true,
            max_holders: 100,
            time_lock_enabled: true,
            unlock_time: null,
            transfer_window_enabled: true,
            transfer_window_open: true,
            conditional_transfer_enabled: true,
          },
          metadata: null,
          initial_supply: null,
          initial_holder: null,
          minting_cap: "1000000000",
          claim_details: {
            claim_topics: [1, 2],
            issuers: [owner],
            issuer_claims: [[1, 2]],
          },
        },
      },
      "auto",
      "deploy fresh test suite",
    );
    state.transactions.createTokenSuite = result.transactionHash;
    save(state);
  }

  const catalogue = await client.queryContractSmart(state.addresses.factory, {
    all_tokens: { start_after: null, limit: 100 },
  });
  const suite = catalogue.tokens.find((item) => item.reference_id === "FRESH-TEST-ASSET-001");
  if (!suite) throw new Error("Fresh test suite not found in factory catalogue");
  Object.assign(state.addresses, {
    token: suite.contract_address,
    identityRegistry: suite.identity_registry,
    trustedIssuersRegistry: suite.trusted_issuers_registry,
    claimTopicsRegistry: suite.claim_topics_registry,
    compliance: suite.compliance,
    complianceAgent: suite.compliance_agent,
    maxBalanceModuleAddress: suite.max_balance_module,
    maxHoldersModuleAddress: suite.max_holders_module,
    timeLockModuleAddress: suite.time_lock_module,
    transferWindowModuleAddress: suite.transfer_window_module,
    conditionalTransferModuleAddress: suite.conditional_transfer_module,
  });
  save(state);

  if (!state.transactions.bindIrToIrs) {
    const result = await client.execute(
      owner,
      state.addresses.identityStorage,
      { bind_identity_registry: { registry: state.addresses.identityRegistry } },
      "auto",
    );
    state.transactions.bindIrToIrs = result.transactionHash;
    save(state);
  }

  if (!state.addresses.testOnchainId) {
    const result = await client.instantiate(
      owner,
      state.codeIds.onchainid,
      { owner },
      "Fresh deployer test OnChainID",
      "auto",
      { admin: owner },
    );
    state.addresses.testOnchainId = result.contractAddress;
    state.transactions.instantiateTestOnchainId = result.transactionHash;
    save(state);
  }

  for (const topic of [1, 2]) {
    const key = "claimTopic" + topic;
    if (!state.transactions[key]) {
      const result = await client.execute(
        owner,
        state.addresses.testOnchainId,
        { add_claim: { topic, issuer: owner, data: "fresh-test", expires_at: null } },
        "auto",
      );
      state.transactions[key] = result.transactionHash;
      save(state);
    }
  }

  if (!state.transactions.storeTestIdentity) {
    const result = await client.execute(
      owner,
      state.addresses.identityStorage,
      {
        add_identity: {
          wallet: owner,
          identity: state.addresses.testOnchainId,
          country: 586,
        },
      },
      "auto",
    );
    state.transactions.storeTestIdentity = result.transactionHash;
    save(state);
  }

  if (!state.transactions.createAsset) {
    const result = await client.execute(
      owner,
      state.addresses.token,
      {
        create_asset: {
          reference_id: "FRESH-TEST-ASSET-001",
          description: "Fresh repaired test asset",
          legal_owner: owner,
          metadata: null,
        },
      },
      "auto",
    );
    state.transactions.createAsset = result.transactionHash;
    save(state);
  }

  const eligibility = await client.queryContractSmart(state.addresses.identityRegistry, {
    is_verified: { wallet: owner },
  });
  if (!eligibility.verified) throw new Error("Deployer test identity is not verified: " + JSON.stringify(eligibility));

  if (!state.transactions.testMint) {
    const result = await client.execute(
      owner,
      state.addresses.token,
      { mint: { recipient: owner, amount: "1000" } },
      "auto",
      "fresh compliant test mint",
    );
    state.transactions.testMint = result.transactionHash;
    save(state);
  }

  state.verification = {
    eligibility,
    balance: await client.queryContractSmart(state.addresses.token, { balance: { address: owner } }),
    totalSupply: await client.queryContractSmart(state.addresses.token, { total_supply: {} }),
    asset: await client.queryContractSmart(state.addresses.token, { asset_info: { asset_id: 1 } }),
    compliance: await client.queryContractSmart(state.addresses.compliance, { config: {} }),
    modules: await client.queryContractSmart(state.addresses.compliance, { modules: {} }),
    roles: await client.queryContractSmart(state.addresses.token, { roles: {} }),
    completedAt: new Date().toISOString(),
  };
  save(state);
  updateFrontendEnv(state);

  console.log("Fresh deployment and compliant test mint succeeded.");
  console.log("Results:", OUTPUT_PATH);
  console.log("Factory:", state.addresses.factory);
  console.log("Token:", state.addresses.token);
  console.log("Test balance:", JSON.stringify(state.verification.balance));
}

main().catch((error) => {
  console.error("Fresh deployment failed:", error.message || error);
  process.exit(1);
});
