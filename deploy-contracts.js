const fs = require('fs');
const path = require('path');
const { SigningCosmWasmClient } = require('@cosmjs/cosmwasm-stargate');
const { DirectSecp256k1HdWallet } = require('@cosmjs/proto-signing');
const { GasPrice } = require('./node_modules/@cosmjs/cosmwasm/node_modules/@cosmjs/stargate');


// Paths to compiled WASM files (produced by workspace optimizer)
const WASM_DIR = path.join(__dirname, 'contracts', 'artifacts');

const CONTRACT_FILES = {
  claimTopics: 'claim_topics_registry_cw.wasm',
  trustedIssuers: 'trusted_issuers_registry_cw.wasm',
  identityStorage: 'identity_registry_storage_cw.wasm',
  identityRegistry: 'identity_registry_cw.wasm',
  compliance: 'compliance_contract_cw.wasm',
  token: 'cw3643_token.wasm',
  factory: 'trex_factory.wasm',
  onchainid: 'onchainid_cw.wasm',
  // Modular Compliance Modules

  maxBalanceModule: 'max_balance_module.wasm',
  maxHoldersModule: 'max_holders_module.wasm',
  timeLockModule: 'time_lock_module.wasm',
  transferWindowModule: 'transfer_window_module.wasm',
  conditionalTransferModule: 'conditional_transfer_module.wasm',
};

async function main() {
  // 1. Load wallet config
  const walletConfigPath = path.join(__dirname, 'wallet.json');
  if (!fs.existsSync(walletConfigPath)) {
    console.error('ERROR: wallet.json not found! Please create it from the wallet.json template.');
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(walletConfigPath, 'utf8'));
  if (!config.mnemonic || config.mnemonic.includes('insert your')) {
    console.error('ERROR: Please add a valid mnemonic to wallet.json.');
    process.exit(1);
  }

  console.log('Connecting to ZigChain network:', config.chainId);
  console.log('RPC Endpoint:', config.rpcEndpoint);

  // 2. Initialize wallet signer
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(config.mnemonic, {
    prefix: config.prefix || 'zig',
  });
  const [account] = await wallet.getAccounts();
  const ownerAddress = account.address;
  console.log('Deployment wallet address:', ownerAddress);

  // 3. Connect client
  const client = await SigningCosmWasmClient.connectWithSigner(
    config.rpcEndpoint,
    wallet,
    {
      gasPrice: GasPrice.fromString(config.gasPrice || '0.025uzig'),
    }
  );

  const balance = await client.getBalance(ownerAddress, 'uzig');
  console.log(`Wallet Balance: ${parseFloat(balance.amount) / 1000000} ZIG`);

  if (parseFloat(balance.amount) === 0) {
    console.error('ERROR: Wallet has 0 ZIG! Please fund your address before deploying.');
    process.exit(1);
  }

  // 4. Verify WASM files exist
  console.log('\n--- Checking WASM Files ---');
  for (const [key, filename] of Object.entries(CONTRACT_FILES)) {
    const wasmPath = path.join(WASM_DIR, filename);
    if (!fs.existsSync(wasmPath)) {
      console.error(`ERROR: WASM file not found at: ${wasmPath}`);
      console.error('Please run the workspace optimizer first (docker run command in README).');
      process.exit(1);
    }
    console.log(`✓ Found ${filename}`);
  }

  const codeIds = {};
  const addresses = {};

  // 5. Store WASM codes
  console.log('\n--- Storing Contracts On-Chain ---');
  for (const [key, filename] of Object.entries(CONTRACT_FILES)) {
    const wasmPath = path.join(WASM_DIR, filename);
    const wasmBytes = fs.readFileSync(wasmPath);
    console.log(`Storing ${filename}...`);

    const result = await client.upload(ownerAddress, wasmBytes, 'auto', `Upload ${filename}`);
    codeIds[key] = result.codeId;
    console.log(`✓ Stored ${filename}. Code ID: ${result.codeId}`);
  }

  console.log('\nAll contracts stored successfully! Code IDs:', codeIds);

  // 6. Instantiate Contracts
  console.log('\n--- Instantiating Core Contracts ---');

  // A. Claim Topics Registry
  console.log('Instantiating Claim Topics Registry...');
  const ctrMsg = {
    owner: ownerAddress,
    required_topics: [1, 2], // 1: KYC, 2: AML
  };
  const ctrResult = await client.instantiate(
    ownerAddress,
    codeIds.claimTopics,
    ctrMsg,
    'Claim Topics Registry',
    'auto'
  );
  addresses.claimTopics = ctrResult.contractAddress;
  console.log(`✓ Claim Topics Registry Address: ${addresses.claimTopics}`);

  // B. Trusted Issuers Registry
  console.log('Instantiating Trusted Issuers Registry...');
  const tirMsg = {
    owner: ownerAddress,
  };
  const tirResult = await client.instantiate(
    ownerAddress,
    codeIds.trustedIssuers,
    tirMsg,
    'Trusted Issuers Registry',
    'auto'
  );
  addresses.trustedIssuers = tirResult.contractAddress;
  console.log(`✓ Trusted Issuers Registry Address: ${addresses.trustedIssuers}`);

  // C. Identity Registry Storage
  console.log('Instantiating Identity Registry Storage...');
  const storageMsg = {
    owner: ownerAddress,
  };
  const storageResult = await client.instantiate(
    ownerAddress,
    codeIds.identityStorage,
    storageMsg,
    'Identity Registry Storage',
    'auto'
  );
  addresses.identityStorage = storageResult.contractAddress;
  console.log(`✓ Identity Registry Storage Address: ${addresses.identityStorage}`);

  // D. Identity Registry
  console.log('Instantiating Identity Registry...');
  const irMsg = {
    owner: ownerAddress,
    trusted_issuers: addresses.trustedIssuers,
    claim_topics: addresses.claimTopics,
    identity_storage: addresses.identityStorage,
  };
  const irResult = await client.instantiate(
    ownerAddress,
    codeIds.identityRegistry,
    irMsg,
    'Identity Registry',
    'auto'
  );
  addresses.identityRegistry = irResult.contractAddress;
  console.log(`✓ Identity Registry Address: ${addresses.identityRegistry}`);

  // E. Compliance Contract (Hub)
  console.log('Instantiating Compliance Hub...');
  const complianceMsg = {
    owner: ownerAddress,
    identity_registry: addresses.identityRegistry,
  };
  const complianceResult = await client.instantiate(
    ownerAddress,
    codeIds.compliance,
    complianceMsg,
    'Compliance Hub',
    'auto'
  );
  addresses.compliance = complianceResult.contractAddress;
  console.log(`✓ Compliance Hub Address: ${addresses.compliance}`);

  // F. TREX Factory
  console.log('Instantiating TREX Factory...');
  const factoryMsg = {
    token_code_id: codeIds.token,
    ctr_code_id: codeIds.claimTopics,
    tir_code_id: codeIds.trustedIssuers,
    compliance_code_id: codeIds.compliance,
    ir_code_id: codeIds.identityRegistry,
    identity_registry_storage: addresses.identityStorage,
    onchainid_code_id: codeIds.onchainid || 1668, // Fallback if not storing onchainid directly
    default_owner: ownerAddress,
    default_issuer: ownerAddress,
    default_controller: ownerAddress,
  };
  const factoryResult = await client.instantiate(
    ownerAddress,
    codeIds.factory,
    factoryMsg,
    'TREX Factory',
    'auto'
  );
  addresses.factory = factoryResult.contractAddress;
  console.log(`✓ TREX Factory Address: ${addresses.factory}`);

  // 7. Bind identity registry storage to identity registry
  console.log('\nBinding Identity Storage to Identity Registry...');
  await client.execute(
    ownerAddress,
    addresses.identityStorage,
    { bind_identity_registry: { registry: addresses.identityRegistry } },
    'auto'
  );
  console.log('✓ Bound identity storage successfully.');

  // 8. Output configuration for the frontend
  console.log('\n======================================================');
  console.log('CONTRACT SUITE SUCCESSFULLY DEPLOYED TO ZIGCHAIN!');
  console.log('======================================================\n');
  console.log('Copy the lines below to your frontend/.env.local file:');
  console.log('------------------------------------------------------');
  console.log(`NEXT_PUBLIC_ZIGCHAIN_RPC="${config.rpcEndpoint}"`);
  console.log(`NEXT_PUBLIC_ZIGCHAIN_CHAIN_ID="${config.chainId}"`);
  console.log(`NEXT_PUBLIC_TREX_IR="${addresses.identityRegistry}"`);
  console.log(`NEXT_PUBLIC_TREX_TIR="${addresses.trustedIssuers}"`);
  console.log(`NEXT_PUBLIC_TREX_CTR="${addresses.claimTopics}"`);
  console.log(`NEXT_PUBLIC_TREX_COMPLIANCE="${addresses.compliance}"`);
  console.log(`NEXT_PUBLIC_TREX_FACTORY="${addresses.factory}"`);
  console.log(`NEXT_PUBLIC_ONCHAINID_CODE_ID="${codeIds.onchainid}"`);
  console.log('------------------------------------------------------');

  console.log('\nDeployment completed successfully.');
}

main().catch((err) => {
  console.error('Fatal Deployment Error:', err);
  process.exit(1);
});
