const fs = require('fs');
const path = require('path');
const { SigningCosmWasmClient } = require('@cosmjs/cosmwasm-stargate');
const { DirectSecp256k1HdWallet } = require('@cosmjs/proto-signing');
const { GasPrice } = require('./node_modules/@cosmjs/cosmwasm/node_modules/@cosmjs/stargate');

async function main() {
  const args = process.argv.slice(2);
  const targetIssuer = args[0];

  if (!targetIssuer) {
    console.error('ERROR: Please specify the KYC Provider address to register.');
    console.log('Usage: node register-issuer.js <kyc-provider-address>');
    process.exit(1);
  }

  // 1. Load wallet config
  const walletConfigPath = path.join(__dirname, 'wallet.json');
  if (!fs.existsSync(walletConfigPath)) {
    console.error('ERROR: wallet.json not found! Please create it.');
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(walletConfigPath, 'utf8'));

  // 2. Load deployed TIR address from frontend env
  const envPath = path.join(__dirname, 'frontend', '.env.local');
  let tirAddress = "";
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    const match = envContent.match(/NEXT_PUBLIC_TREX_TIR="([^"]+)"/);
    if (match) tirAddress = match[1];
  }

  if (!tirAddress) {
    console.error('ERROR: Deployed TIR address not found in frontend/.env.local');
    process.exit(1);
  }

  console.log(`Connecting to network...`);
  console.log(`TIR Address: ${tirAddress}`);
  console.log(`Registering KYC Provider: ${targetIssuer}`);

  // 3. Initialize Client
  const ownerWallet = await DirectSecp256k1HdWallet.fromMnemonic(config.mnemonic, {
    prefix: config.prefix || 'zig',
  });
  const [ownerAccount] = await ownerWallet.getAccounts();
  const ownerAddress = ownerAccount.address;

  const client = await SigningCosmWasmClient.connectWithSigner(
    config.rpcEndpoint,
    ownerWallet,
    {
      gasPrice: GasPrice.fromString(config.gasPrice || '0.025uzig'),
    }
  );

  console.log(`Executing AddIssuer...`);
  const result = await client.execute(
    ownerAddress,
    tirAddress,
    {
      add_issuer: {
        issuer: targetIssuer,
        topics: [1], // Topic 1 (KYC)
      }
    },
    'auto'
  );

  console.log('🟢 SUCCESS: Registered KYC Provider successfully! Transaction Hash:', result.transactionHash);
}

main().catch(console.error);
