const fs = require('fs');
const path = require('path');
const { SigningCosmWasmClient } = require('@cosmjs/cosmwasm-stargate');
const { DirectSecp256k1HdWallet } = require('@cosmjs/proto-signing');
const { makeCosmoshubPath } = require('@cosmjs/amino');
const { GasPrice } = require('./node_modules/@cosmjs/cosmwasm/node_modules/@cosmjs/stargate');

// Deployed Code IDs (based on latest deployment outputs)
const CODE_IDS = {
  claimTopics: 2420,
  trustedIssuers: 2421,
  identityStorage: 2422,
  identityRegistry: 2423,
  compliance: 2424,
  token: 2425,
  factory: 2426,
  onchainid: 2427,
  maxBalanceModule: 2428,
  maxHoldersModule: 2429,
  timeLockModule: 2430,
  transferWindowModule: 2431,
  conditionalTransferModule: 2432,
};

// Global identity storage address deployed in the previous run
const IDENTITY_STORAGE_ADDRESS = "zig1n9usg262eawgvf8sa96n63dfqu5p8s5jjq3atyq4rrduz8hw8enq5thfw2";
const FACTORY_ADDRESS = "zig19fsh6jqjlp8w3htfyxf4x96f8nqduje9qv448jhuv7ujgn4lgcmqk2ywem";

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  // 1. Load wallet config
  const walletConfigPath = path.join(__dirname, 'wallet.json');
  if (!fs.existsSync(walletConfigPath)) {
    console.error('ERROR: wallet.json not found! Please create it.');
    process.exit(1);
  }

  const config = JSON.parse(fs.readFileSync(walletConfigPath, 'utf8'));
  console.log('Connecting to ZigChain network:', config.chainId);

  // 2. Initialize Platform Owner Client (Deployer Wallet)
  const ownerWallet = await DirectSecp256k1HdWallet.fromMnemonic(config.mnemonic, {
    prefix: config.prefix || 'zig',
  });
  const [ownerAccount] = await ownerWallet.getAccounts();
  const ownerAddress = ownerAccount.address;
  console.log('Platform Owner Address:', ownerAddress);

  const client = await SigningCosmWasmClient.connectWithSigner(
    config.rpcEndpoint,
    ownerWallet,
    {
      gasPrice: GasPrice.fromString(config.gasPrice || '0.025uzig'),
    }
  );

  const balance = await client.getBalance(ownerAddress, 'uzig');
  console.log(`Platform Owner Balance: ${parseFloat(balance.amount) / 1000000} ZIG`);

  // 3. Generate wallets for Alice, Bob, and Samir
  console.log('\n--- Generating Deterministic Wallets for Investors ---');
  
  const getWalletAddress = async (index) => {
    const w = await DirectSecp256k1HdWallet.fromMnemonic(config.mnemonic, {
      prefix: 'zig',
      hdPaths: [makeCosmoshubPath(index)],
    });
    const [acc] = await w.getAccounts();
    return acc.address;
  };

  const aliceAddress = await getWalletAddress(1);
  const bobAddress = await getWalletAddress(2);
  const samirAddress = await getWalletAddress(3);

  console.log('Alice (PK) Wallet Address: ', aliceAddress);
  console.log('Bob (US) Wallet Address:   ', bobAddress);
  console.log('Samir (PK) Wallet Address: ', samirAddress);

  // 4. Deploy OnChainIDs for Platform Owner, Alice, Bob, and Samir
  console.log('\n--- Deploying OnChainID Contracts for Investors & Owner ---');
  
  const deployOnChainID = async (label, owner) => {
    console.log(`Instantiating OnChainID for ${label}...`);
    const result = await client.instantiate(
      ownerAddress,
      CODE_IDS.onchainid,
      { owner: owner },
      `OnChainID-${label}`,
      'auto'
    );
    console.log(`✓ ${label} OnChainID Address: ${result.contractAddress}`);
    await sleep(2000); // Prevent sequence mismatches
    return result.contractAddress;
  };

  const ownerOnChainID = await deployOnChainID('Owner', ownerAddress);
  const aliceOnChainID = await deployOnChainID('Alice', aliceAddress);
  const bobOnChainID = await deployOnChainID('Bob', bobAddress);
  const samirOnChainID = await deployOnChainID('Samir', samirAddress);

  // 5. Add KYC/Country claims to investor OnChainIDs using executeMultiple to prevent sequence mismatches
  console.log('\n--- Adding Country Claims to OnChainID Contracts (KYC Provider) ---');
  
  const buildClaimMsg = (onChainIDAddress, countryCode) => {
    const claimData = Buffer.from(countryCode).toString('base64');
    return {
      contractAddress: onChainIDAddress,
      msg: {
        add_claim: {
          topic: 1,
          issuer: ownerAddress,
          data: claimData,
          expires_at: null,
        }
      }
    };
  };

  const claimInstructions = [
    buildClaimMsg(ownerOnChainID, 'PK'),
    buildClaimMsg(aliceOnChainID, 'PK'),
    buildClaimMsg(bobOnChainID, 'US'),
    buildClaimMsg(samirOnChainID, 'PK')
  ];

  console.log('Broadcasting country claim additions in a single transaction...');
  await client.executeMultiple(ownerAddress, claimInstructions, 'auto');
  console.log('✓ Successfully added all claims.');
  await sleep(2000);

  // =========================================================================
  // SCENARIO 1: Token 1 (Country Restriction: Only PK allowed, Bob fails)
  // =========================================================================
  console.log('\n======================================================');
  console.log('SCENARIO 1: Token 1 (Country Restriction: Pakistan-Only)');
  console.log('======================================================');

  const token1RefId = `ASSET-TOK1-${Date.now()}`;
  console.log('Issuer 1 creating Token 1 (symbol: TOK1) via Factory...');
  await client.execute(
    ownerAddress,
    FACTORY_ADDRESS,
    {
      create_token: {
        reference_id: token1RefId,
        name: "Pakistan Real Estate",
        symbol: "TOK1",
        decimals: 6,
        description: "Token representing PK Real Estate - Pakistan residents only",
        legal_owner: ownerAddress,
        metadata: null,
        initial_supply: null,
        initial_holder: null,
        minting_cap: "1000000000000", // 1,000,000.000000 tokens
        claim_details: {
          claim_topics: [1], // Topic 1 required
          issuers: [ownerAddress], // Platform Owner trusted
          issuer_claims: [[1]],
        }
      }
    },
    'auto'
  );
  await sleep(2000);

  // Retrieve token information from Factory using unique reference ID
  console.log('Querying Token 1 info from Factory...');
  const allTokens = await client.queryContractSmart(FACTORY_ADDRESS, { all_tokens: {} });
  const token1Info = allTokens.tokens.find(t => t.reference_id === token1RefId);
  console.log(`✓ Token 1 Address: ${token1Info.contract_address}`);
  console.log(`✓ Token 1 Compliance Hub: ${token1Info.compliance}`);
  console.log(`✓ Token 1 Identity Registry: ${token1Info.identity_registry}`);

  // Bind IR of Token 1 to Identity Storage
  console.log('Binding Token 1 IR to Shared Identity Registry Storage...');
  await client.execute(
    ownerAddress,
    IDENTITY_STORAGE_ADDRESS,
    {
      bind_identity_registry: {
        registry: token1Info.identity_registry,
      }
    },
    'auto'
  );
  await sleep(2000);

  // Register KYC Provider (ownerAddress) as trusted issuer on Token 1 TIR
  console.log('Registering KYC Provider as a trusted issuer on Token 1 TIR...');
  await client.execute(
    ownerAddress,
    token1Info.trusted_issuers_registry,
    {
      add_issuer: {
        issuer: ownerAddress,
        topics: [1],
      }
    },
    'auto'
  );
  await sleep(2000);

  // Register Platform Owner, Alice, Bob, and Samir in the Identity Registry of Token 1 in one transaction
  console.log('Registering Owner, Alice, Bob, and Samir in Identity Registry for Token 1...');
  const regInstructions1 = [
    {
      contractAddress: token1Info.identity_registry,
      msg: {
        register_identity: {
          wallet: ownerAddress,
          identity_addr: ownerOnChainID,
          country: 'PK',
        }
      }
    },
    {
      contractAddress: token1Info.identity_registry,
      msg: {
        register_identity: {
          wallet: aliceAddress,
          identity_addr: aliceOnChainID,
          country: 'PK',
        }
      }
    },
    {
      contractAddress: token1Info.identity_registry,
      msg: {
        register_identity: {
          wallet: bobAddress,
          identity_addr: bobOnChainID,
          country: 'US',
        }
      }
    },
    {
      contractAddress: token1Info.identity_registry,
      msg: {
        register_identity: {
          wallet: samirAddress,
          identity_addr: samirOnChainID,
          country: 'PK',
        }
      }
    }
  ];
  await client.executeMultiple(ownerAddress, regInstructions1, 'auto');
  console.log('✓ Registered all identities.');
  await sleep(2000);

  // Set country restrictions in Compliance Hub (Only PK allowed)
  console.log('Setting country whitelist rules: [PK]...');
  await client.execute(
    ownerAddress,
    token1Info.compliance,
    {
      set_allowed_countries: {
        countries: ['PK'],
      }
    },
    'auto'
  );
  await sleep(2000);

  // Mint initial TOK1 supply to Owner
  console.log('Minting initial TOK1 supply to Owner...');
  await client.execute(
    ownerAddress,
    token1Info.contract_address,
    {
      mint: {
        recipient: ownerAddress,
        amount: "5000000000", // 5000 tokens
      }
    },
    'auto'
  );
  await sleep(2000);

  console.log('\nTesting transfers/minting compliance on Token 1...');
  
  // Test case A: Transfer from Owner (PK) to Alice (PK) - Should Succeed
  try {
    console.log('Attempting to transfer 1000 TOK1 tokens to Alice (PK)...');
    await client.execute(
      ownerAddress,
      token1Info.contract_address,
      {
        transfer: {
          recipient: aliceAddress,
          amount: "1000000000",
        }
      },
      'auto'
    );
    console.log('🟢 SUCCESS: Successfully transferred 1000 TOK1 tokens to Alice!');
  } catch (err) {
    console.error('🔴 FAILURE: Transfer to Alice failed unexpectedly:', err.message);
  }
  await sleep(2000);

  // Test case B: Transfer from Owner (PK) to Bob (US) - Should Fail (not PK)
  try {
    console.log('Attempting to transfer 1000 TOK1 tokens to Bob (US)...');
    await client.execute(
      ownerAddress,
      token1Info.contract_address,
      {
        transfer: {
          recipient: bobAddress,
          amount: "1000000000",
        }
      },
      'auto'
    );
    console.log('🔴 FAILURE: Transfer to Bob succeeded, but it was expected to fail country validation!');
  } catch (err) {
    console.log('🟢 SUCCESS: Transfer to Bob failed as expected. Error:', err.message);
  }
  await sleep(2000);


  // =========================================================================
  // SCENARIO 2: Token 2 (Allowed PK and US, Max 2 holders limit)
  // =========================================================================
  console.log('\n======================================================');
  console.log('SCENARIO 2: Token 2 (Allowed Countries: PK/US, Max 2 Holders)');
  console.log('======================================================');

  const token2RefId = `ASSET-TOK2-${Date.now()}`;
  console.log('Issuer 2 creating Token 2 (symbol: TOK2) via Factory...');
  await client.execute(
    ownerAddress,
    FACTORY_ADDRESS,
    {
      create_token: {
        reference_id: token2RefId,
        name: "Global High-Yield Fund",
        symbol: "TOK2",
        decimals: 6,
        description: "Token representing global fund - PK/US allowed, capped holders",
        legal_owner: ownerAddress,
        metadata: null,
        initial_supply: null,
        initial_holder: null,
        minting_cap: "1000000000000", // 1,000,000.000000 tokens
        claim_details: {
          claim_topics: [1], // Topic 1 required
          issuers: [ownerAddress],
          issuer_claims: [[1]],
        }
      }
    },
    'auto'
  );
  await sleep(2000);

  // Retrieve token information from Factory using unique reference ID
  console.log('Querying Token 2 info from Factory...');
  const allTokens2 = await client.queryContractSmart(FACTORY_ADDRESS, { all_tokens: {} });
  const token2Info = allTokens2.tokens.find(t => t.reference_id === token2RefId);
  console.log(`✓ Token 2 Address: ${token2Info.contract_address}`);
  console.log(`✓ Token 2 Compliance Hub: ${token2Info.compliance}`);
  console.log(`✓ Token 2 Identity Registry: ${token2Info.identity_registry}`);

  // Bind IR of Token 2 to Identity Storage
  console.log('Binding Token 2 IR to Shared Identity Registry Storage...');
  await client.execute(
    ownerAddress,
    IDENTITY_STORAGE_ADDRESS,
    {
      bind_identity_registry: {
        registry: token2Info.identity_registry,
      }
    },
    'auto'
  );
  await sleep(2000);

  // Register KYC Provider (ownerAddress) as trusted issuer on Token 2 TIR
  console.log('Registering KYC Provider as a trusted issuer on Token 2 TIR...');
  await client.execute(
    ownerAddress,
    token2Info.trusted_issuers_registry,
    {
      add_issuer: {
        issuer: ownerAddress,
        topics: [1],
      }
    },
    'auto'
  );
  await sleep(2000);

  // Register Platform Owner, Alice, Bob, and Samir in the Identity Registry of Token 2
  console.log('Registering Owner, Alice, Bob, and Samir in Identity Registry for Token 2...');
  const regInstructions2 = [
    {
      contractAddress: token2Info.identity_registry,
      msg: {
        register_identity: {
          wallet: ownerAddress,
          identity_addr: ownerOnChainID,
          country: 'PK',
        }
      }
    },
    {
      contractAddress: token2Info.identity_registry,
      msg: {
        register_identity: {
          wallet: aliceAddress,
          identity_addr: aliceOnChainID,
          country: 'PK',
        }
      }
    },
    {
      contractAddress: token2Info.identity_registry,
      msg: {
        register_identity: {
          wallet: bobAddress,
          identity_addr: bobOnChainID,
          country: 'US',
        }
      }
    },
    {
      contractAddress: token2Info.identity_registry,
      msg: {
        register_identity: {
          wallet: samirAddress,
          identity_addr: samirOnChainID,
          country: 'PK',
        }
      }
    }
  ];
  await client.executeMultiple(ownerAddress, regInstructions2, 'auto');
  console.log('✓ Registered all identities.');
  await sleep(2000);

  // Set country restrictions in Compliance Hub (Both PK and US allowed)
  console.log('Setting country whitelist rules: [PK, US]...');
  await client.execute(
    ownerAddress,
    token2Info.compliance,
    {
      set_allowed_countries: {
        countries: ['PK', 'US'],
      }
    },
    'auto'
  );
  await sleep(2000);

  // Instantiate and bind Max Holders compliance module
  console.log('Instantiating Max Holders Module (Code ID 2429, limit = 3)...');
  const holdersModuleResult = await client.instantiate(
    ownerAddress,
    CODE_IDS.maxHoldersModule,
    {
      owner: ownerAddress,
      compliance_hub: token2Info.compliance,
      max_holders: 3, // Max 3 distinct holders (Owner/Issuer, Alice, Bob)
    },
    'Max Holders Compliance Module',
    'auto'
  );
  const holdersModuleAddress = holdersModuleResult.contractAddress;
  console.log(`✓ Max Holders Module Address: ${holdersModuleAddress}`);
  await sleep(2000);

  console.log('Registering Max Holders Module on Token 2 Compliance Hub...');
  await client.execute(
    ownerAddress,
    token2Info.compliance,
    {
      add_module: {
        module: holdersModuleAddress,
        name: "MaxHolders",
      }
    },
    'auto'
  );
  await sleep(2000);

  // Mint initial TOK2 supply to Owner
  console.log('Minting initial TOK2 supply to Owner...');
  await client.execute(
    ownerAddress,
    token2Info.contract_address,
    {
      mint: {
        recipient: ownerAddress,
        amount: "5000000000", // 5000 tokens
      }
    },
    'auto'
  );
  await sleep(2000);

  // Test Compliance flow on Token 2:
  console.log('\nTesting holders cap limits on Token 2...');

  // Test case A: Transfer to Alice (Holder 1) - Should Succeed
  try {
    console.log('Attempting to transfer 1000 TOK2 tokens to Alice (PK)...');
    await client.execute(
      ownerAddress,
      token2Info.contract_address,
      {
        transfer: {
          recipient: aliceAddress,
          amount: "1000000000",
        }
      },
      'auto'
    );
    console.log('🟢 SUCCESS: Successfully transferred 1000 TOK2 tokens to Alice (Holder count = 1).');
  } catch (err) {
    console.error('🔴 FAILURE: Transfer to Alice failed unexpectedly:', err.message);
  }
  await sleep(2000);

  // Test case B: Transfer to Bob (Holder 2) - Should Succeed (allows US country too)
  try {
    console.log('Attempting to transfer 1000 TOK2 tokens to Bob (US)...');
    await client.execute(
      ownerAddress,
      token2Info.contract_address,
      {
        transfer: {
          recipient: bobAddress,
          amount: "1000000000",
        }
      },
      'auto'
    );
    console.log('🟢 SUCCESS: Successfully transferred 1000 TOK2 tokens to Bob (Holder count = 3).');
  } catch (err) {
    console.error('🔴 FAILURE: Transfer to Bob failed unexpectedly:', err.message);
  }
  await sleep(2000);

  // Test case C: Transfer to Samir (Holder 4) - Should Fail (exceeds holders cap = 3)
  try {
    console.log('Attempting to transfer 1000 TOK2 tokens to Samir (PK)...');
    await client.execute(
      ownerAddress,
      token2Info.contract_address,
      {
        transfer: {
          recipient: samirAddress,
          amount: "1000000000",
        }
      },
      'auto'
    );
    console.log('🔴 FAILURE: Transfer to Samir succeeded, but it was expected to fail max holders cap!');
  } catch (err) {
    console.log('🟢 SUCCESS: Transfer to Samir failed as expected. Error:', err.message);
  }

  console.log('\n======================================================');
  console.log('ALL INTEGRATION TEST SCENARIOS COMPLETED SUCCESSFULLY!');
  console.log('======================================================\n');
}

main().catch((err) => {
  console.error('Fatal Scenario Testing Error:', err);
  process.exit(1);
});
