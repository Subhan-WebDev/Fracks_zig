const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DirectSecp256k1HdWallet } = require("@cosmjs/proto-signing");
const { SigningCosmWasmClient } = require("@cosmjs/cosmwasm-stargate");
const { GasPrice } = require("./node_modules/@cosmjs/cosmwasm/node_modules/@cosmjs/stargate");

async function main() {
  const root = __dirname;
  const walletPath = path.join(root, "wallet.json");
  const wasmPath = path.join(root, "contracts", "artifacts", "trex_factory.wasm");
  const factoryAddress = process.argv[2] || process.env.FACTORY_CONTRACT_ADDRESS;
  if (!factoryAddress) throw new Error("Pass the existing factory address as the first argument or FACTORY_CONTRACT_ADDRESS");
  if (!fs.existsSync(walletPath)) throw new Error("wallet.json is missing");
  if (!fs.existsSync(wasmPath)) throw new Error("Factory Wasm is missing: " + wasmPath);

  const config = JSON.parse(fs.readFileSync(walletPath, "utf8"));
  if (!config.mnemonic || config.mnemonic.includes("insert your")) throw new Error("wallet.json does not contain a valid mnemonic");
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(config.mnemonic, { prefix: config.prefix || "zig" });
  const [account] = await wallet.getAccounts();
  const client = await SigningCosmWasmClient.connectWithSigner(config.rpcEndpoint, wallet, {
    gasPrice: GasPrice.fromString(config.gasPrice || "0.025uzig"),
  });

  const before = await client.getContract(factoryAddress);
  if (!before.admin) throw new Error("Factory has no migration admin");
  if (before.admin !== account.address) {
    throw new Error(`Signing wallet ${account.address} is not factory admin ${before.admin}`);
  }
  const wasm = fs.readFileSync(wasmPath);
  const checksum = crypto.createHash("sha256").update(wasm).digest("hex");
  console.log("Factory:", factoryAddress);
  console.log("Migration admin:", before.admin);
  console.log("Current code ID:", before.codeId);
  console.log("Wasm SHA-256:", checksum);
  if (process.argv.includes("--dry-run")) {
    console.log("Dry run complete; no transaction submitted.");
    return;
  }

  const upload = await client.upload(account.address, wasm, "auto", "Store dormant-compliance TREX factory");
  console.log("New code ID:", upload.codeId);
  console.log("Store transaction:", upload.transactionHash);
  const migrated = await client.migrate(account.address, factoryAddress, upload.codeId, {}, "auto", "Migrate TREX factory for dormant compliance");
  console.log("Migration transaction:", migrated.transactionHash);
  const after = await client.getContract(factoryAddress);
  if (after.codeId !== upload.codeId) throw new Error(`Migration verification failed: expected ${upload.codeId}, found ${after.codeId}`);

  const result = {
    factoryAddress,
    admin: after.admin,
    previousCodeId: before.codeId,
    newCodeId: after.codeId,
    wasmSha256: checksum,
    storeTxHash: upload.transactionHash,
    migrateTxHash: migrated.transactionHash,
    migratedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(root, "factory-migration-result.json"), JSON.stringify(result, null, 2));
  console.log("Verified factory code ID:", after.codeId);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});