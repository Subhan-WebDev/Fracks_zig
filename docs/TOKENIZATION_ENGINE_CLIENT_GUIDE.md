# Fracks CW-3643 Tokenization Engine

## Client Product and Technical Guide

**Document purpose:** This guide describes the capabilities, operating model, contract architecture, user roles, lifecycle, controls, and current boundaries of the Fracks tokenization engine on ZigChain. It is intended for business stakeholders, compliance teams, platform operators, token issuers, KYC providers, implementation teams, and auditors.

> Status: testnet-ready implementation. The engine has internal automated tests and security hardening, but it must receive an independent formal audit before any mainnet or production launch.

---

## 1. Executive overview

The Fracks tokenization engine is a regulated-asset token framework implemented as a suite of CosmWasm smart contracts. Its design follows the functional model of ERC-3643: identity-gated ownership, trusted claims, token-specific eligibility, modular compliance, controlled issuance, administrative recovery, and lifecycle controls.

The platform can be used to tokenize assets such as real estate interests, funds, private securities, commodities, debt instruments, or other permissioned real-world assets. Every token suite is independently configured. A platform operator can deploy a suite on behalf of a client while assigning the client as the token owner and assigning separate issuer, compliance, KYC, and operational roles.

The blockchain remains the source of truth. The current frontend communicates directly with ZigChain through Next.js API routes for RPC/query access and signs transactions in the user's browser wallet. It does not require a custody backend, application database, or blockchain indexer.

### Core value proposition

- Deploy an isolated regulated-token suite for each asset or offering.
- Separate platform, token owner, token issuer, controller, KYC provider, and investor responsibilities.
- Admit only investors whose identity and required claims satisfy that token's policy.
- Enforce country rules and modular compliance on minting and transfers.
- Manage issuance, forced operations, wallet recovery, freezing, pausing, and redemption on-chain.
- Publish asset metadata through the factory for marketplace discovery.
- Preserve a complete transaction and event trail on ZigChain.

---

## 2. How the engine is structured

The engine uses shared platform infrastructure plus a dedicated suite for every token.

```text
Platform owner
  |
  +-- Identity Registry Storage (shared identity-to-wallet records)
  +-- TREX Factory (deploys and catalogs token suites)
          |
          +-- Token A suite
          |     +-- CW-3643 Token
          |     +-- Identity Registry
          |     +-- Claim Topics Registry
          |     +-- Trusted Issuers Registry
          |     +-- Compliance Hub
          |     +-- Selected Compliance Modules
          |
          +-- Token B suite (independent policies and roles)
          +-- Token C suite (independent policies and roles)

KYC provider
  +-- OnChainID identities and signed/issued claims

Investor wallet
  +-- linked identity + country + claims
  +-- evaluated separately by each token suite
```

An identity record may be reused across the platform, but eligibility is token-specific. For example, an investor can reuse the same wallet and OnChainID for Token A and Token B. However, Token B independently checks its own required topics and trusted KYC providers. Passing KYC for Token A does not automatically mean that the investor is eligible for Token B.

---

## 3. Roles and responsibilities

| Role | Main responsibility | Typical capabilities |
|---|---|---|
| Platform owner | Operates shared infrastructure and deploys client suites | Own factory and shared storage; deploy suites; configure code IDs and platform settings |
| Token owner | Governs one tokenized asset | Manage token agents, validators, rules, limits, governance, and administrative configuration |
| Token issuer | Controls supply creation | Mint approved quantities, approve asset issuance requests, and perform authorized burns |
| Controller / compliance operator | Handles regulated intervention | Force transfer, force burn, freeze/unfreeze, denylist, pause/unpause, recovery and compliance operations where authorized |
| KYC provider / trusted claim issuer | Verifies investors and issues claims | Create/update OnChainID claims for supported topics and participate in identity registration workflow |
| Identity Registry operator | Maintains token-specific wallet-to-identity enrollment | Register, update, remove identities and countries for the token suite |
| Agent | Performs delegated token operations | Execute the operations explicitly permitted by the token contract's authorization model |
| Governance member | Approves sensitive governed actions | Submit, approve, and execute supported governance proposals subject to threshold |
| Investor | Holds and transfers eligible tokens | Connect wallet, view assets, complete KYC, receive issuance, transfer when compliant, and request redemption |

Roles may be assigned to different wallets. A platform owner deploying a suite on behalf of a client does not need to remain its token owner. The factory accepts separate owner, issuer, and controller addresses per suite.

---

## 4. Smart-contract inventory

The repository contains 13 CosmWasm contract packages.

| Contract | Purpose |
|---|---|
| `trex_factory` | Deploys complete token suites, assigns per-suite roles, seeds trusted issuer policy, assigns a sequential asset ID, and exposes the asset catalog |
| `cw3643-token` | Regulated fungible token, supply control, transfers, recovery, RWA lifecycle, governance, and administrative controls |
| `identity_registry_storage` | Shared mapping of investor wallets to OnChainID contracts and country codes; can link multiple Identity Registries |
| `identity_registry` | Token-specific enrollment and verification entry point; evaluates identity, country, claim topics, and trusted issuers |
| `onchainid` | Investor identity contract containing claims organized by topic |
| `claim_topics_registry` | Defines which claim topics are required for a particular token suite |
| `trusted_issuers_registry` | Defines trusted KYC/claim issuers and the topics each provider may attest |
| `compliance_contract` | Compliance hub that binds the token, applies country/address policy, queries modules, and receives authenticated lifecycle callbacks |
| `max_balance_module` | Limits the maximum token balance an address may hold |
| `max_holders_module` | Limits the total number of token holders |
| `time_lock_module` | Restricts secondary transfers until configured unlock times |
| `transfer_window_module` | Restricts secondary transfers to an open time window |
| `conditional_transfer_module` | Requires explicit approval for selected secondary transfers |

Each deployed token suite receives its own Token, Identity Registry, Claim Topics Registry, Trusted Issuers Registry, and Compliance Hub. Compliance modules are separately instantiated and attached according to the offering's rules.

---

## 5. End-to-end tokenization lifecycle

### 5.1 Deploy platform infrastructure

The platform owner stores the approved contract code on ZigChain, instantiates the shared Identity Registry Storage, and instantiates the TREX Factory with the required code IDs. These contracts become the reusable platform layer.

### 5.2 Deploy a token suite

For every new asset, the platform owner calls the factory with:

- token name, symbol, decimals, reference ID, and description;
- legal owner and optional metadata;
- token owner, issuer, and controller wallets;
- required claim topics;
- trusted KYC provider addresses and the topics each provider supports;
- mint cap and other token configuration;
- initial country policy and subsequent compliance configuration.

The factory deploys and connects the token's registries and compliance contracts, binds the token to its Compliance Hub, records all suite addresses, and publishes the asset in its catalog. Trusted issuer policy is created atomically with the suite, avoiding an unconfigured KYC window.

### 5.3 Attach compliance modules

The factory now instantiates a unique five-module stack for every token suite before the first mint. The deployment request selects which modules are enabled and supplies their initial limits, windows, locks, and country policy. Enabled modules are attached atomically; disabled modules remain suite-specific and cataloged without affecting transfers.

A dedicated compliance agent is assigned as owner of the Compliance Hub and all five module instances. The factory temporarily controls the hub only while binding the token and attaching enabled modules, then hands control to the compliance agent. Modules authenticate callbacks from their suite's Compliance Hub.

### 5.4 Configure identity storage

The owner of the shared Identity Registry Storage explicitly links the new token's Identity Registry. This permission step allows that registry to use the shared wallet, identity, and country records. Binding is deliberately owner-controlled; it is not silently performed by an untrusted callback.

### 5.5 Onboard an investor

1. The investor connects a ZigChain wallet and supplies KYC information outside or through the platform's chosen KYC workflow.
2. An OnChainID contract represents the investor's reusable on-chain identity.
3. A trusted KYC provider adds claims for the relevant topics, such as identity verification, accredited status, sanctions screening, or investor classification.
4. The token's Identity Registry operator registers the investor wallet, OnChainID address, and three-digit numeric country code in the shared storage through the registry workflow.
5. The token's Identity Registry verifies that every required topic has a valid claim from an issuer trusted for that topic.
6. The compliance policy checks the investor's country and applicable modules.

Registration and verification are different concepts. A wallet can be registered but still fail verification if required claims, trusted issuers, country eligibility, or compliance requirements are missing.

### 5.6 Create the on-chain asset record

The authorized token operator creates the token's `AssetInfo` record, containing the real-world asset reference and associated metadata. The implementation supports one underlying asset record per token contract. The token's asset accounting starts from the current token supply and remains synchronized with later mint and burn operations.

### 5.7 Issue or mint tokens

Tokens can be created through direct authorized minting or the RWA issue-request/approval flow. Both paths use the same protected mint core and enforce:

- caller authorization;
- non-zero amount;
- token not paused;
- recipient not frozen or otherwise restricted;
- mint cap and supply cap;
- verified identity;
- allowed-country policy;
- all attached modules' `CanMint` checks;
- compliance lifecycle callback after successful state change.

No initial supply should be supplied during factory deployment. Supply is minted only after registries, country policy, and modules are fully configured.

### 5.8 Transfer tokens

For a normal transfer, the token checks the sender and recipient status, recipient identity, compliance policy, allowances where applicable, transfer limits, balances, and attached modules before changing balances. After the transfer it sends an authenticated callback so stateful modules can update their tracked balances, holder counts, and related state.

### 5.9 Recovery and regulated intervention

Authorized operators can freeze accounts, maintain a denylist, pause the token, force-transfer tokens, force-burn tokens, and replace a lost investor wallet. Wallet replacement requires the new wallet to be verified and compliant, and it synchronizes compliance modules through the same transfer callback path.

### 5.10 Redemption

An investor may request redemption against the asset. Tokens are locked/moved as part of the request. An authorized operator may approve or reject the request, and the investor may cancel a pending request where permitted. Cancellation or rejection refunds the locked balance. Approved redemption burns supply and reduces the asset's tokenized total.

---

## 6. Identity, KYC, and trusted claims

### Identity model

- A wallet is linked to an OnChainID contract and country in Identity Registry Storage.
- A token's Identity Registry reads that storage and applies its own claim rules.
- Claim Topics Registry states what evidence the token requires.
- Trusted Issuers Registry states which KYC providers may issue each topic.
- OnChainID holds the claims issued for the investor.

### Multi-provider and multi-token behavior

A platform can use multiple KYC providers. Provider 1 may be trusted for topics 1 and 2, while Provider 2 may be trusted only for topic 2. A claim satisfies a requirement only when its issuer is trusted by that token for that topic.

Identity reuse avoids recreating an investor identity for every offering, but policy is not globally inherited. If Token A and Token B both trust the same provider and require the same still-valid claims, the existing identity may satisfy both after token-specific registration. If Token B requires another topic or trusts a different issuer, the investor must obtain the additional acceptable claim.

### Country codes

Countries use numeric ISO-style strings such as `586` for Pakistan and `840` for the United States. Values must contain exactly three digits and be in the supported `001`-`999` range. An empty or malformed value is rejected. If a token allows only `586`, a wallet registered as country `840` cannot be minted to or receive a compliant transfer.

The verification path fails closed: absent or invalid identity, claim, trusted issuer, claim topic, registry, or compliance configuration produces a denial rather than silently permitting the operation.

---

## 7. Compliance engine

The Compliance Hub combines base policy with optional modules.

### Built-in hub policy

- **Allowed countries:** permit only investors registered in configured countries.
- **Per-address limit:** limit the amount an address may receive or hold according to hub policy.
- **Token binding:** accept lifecycle callbacks only from the bound token.
- **Identity Registry binding:** use the correct registry for country and identity checks.
- **Preflight checks:** expose `CanTransfer` and `CanMint` so the token can reject before balances change.
- **Lifecycle callbacks:** receive `Created`, `Transferred`, and `Destroyed` after successful mint, transfer, and burn operations.

### Compliance modules

| Module | What it enforces | Primary mint behavior |
|---|---|---|
| Maximum balance | Recipient cannot exceed the configured holding limit | Checked through `CanMint` |
| Maximum holders | Mint/transfer cannot create more holders than permitted | Checked through `CanMint` |
| Time lock | Secondary transfer blocked until configured unlock time | Primary issuance is allowed; secondary transfer is governed |
| Transfer window | Secondary transfer allowed only while the window is open | Primary issuance is allowed; secondary transfer is governed |
| Conditional transfer | Secondary transfer requires a matching approval unless exempt | Primary issuance is allowed; secondary transfer is governed |

Stateful modules update only through authenticated callbacks. Balance and holder-count decreases use strict arithmetic; inconsistent module state causes a failure instead of silently saturating to zero.

---

## 8. Token contract feature and function catalogue

The following catalogue describes the functional API of `cw3643-token`. Exact JSON field names and schemas should be generated from the contract schema when integrating.

### Standard token operations

| Function | Purpose |
|---|---|
| `Transfer` | Move tokens from the caller to an eligible recipient |
| `Approve` | Set an allowance for a spender |
| `TransferFrom` | Spend an approved allowance and transfer compliantly |
| `Balance` query | Read an address balance |
| `Allowance` query | Read an owner/spender allowance |
| `TokenInfo` query | Read token metadata |
| `TotalSupply` query | Read current issued supply |

### Supply and issuer operations

| Function | Purpose |
|---|---|
| `Mint` | Create tokens for a verified and compliant investor |
| `Burn` | Burn tokens through an authorized standard path |
| `ForceBurn` | Administrative/regulated burn with required authorization |
| `Cap` query | Read the configured overall cap |
| `MintingCap` query | Read the active minting cap |

### Administrative transfer operations

| Function | Purpose |
|---|---|
| `ForceTransfer` | Move tokens under authorized legal/compliance intervention |
| `BatchTransfer` | Execute multiple transfer instructions in one transaction |
| `ReplaceWallet` | Recover an investor position from an old wallet to a verified replacement wallet |

### Investor status and operational controls

| Function | Purpose |
|---|---|
| `SetKycStatus` | Maintain token-side KYC status where used by configuration |
| `BatchSetKyc` | Update multiple token-side KYC status entries |
| `AddToDenylist` / `RemoveFromDenylist` | Block or restore an address |
| `Freeze` / `Unfreeze` | Freeze or unfreeze an address |
| `FreezeMany` | Apply freezing to multiple addresses |
| `Pause` / `Unpause` | Stop or resume protected token activity globally |
| `KycStatus` query | Read token-side KYC state |
| `Frozen` query | Read frozen status |
| `Paused` query | Read global pause state |

### Role and validator administration

| Function | Purpose |
|---|---|
| `UpdateOwner` | Transfer token ownership |
| `UpdateIssuer` | Change the supply issuer role |
| `UpdateController` | Change the controller/compliance role |
| `UpdateValidators` | Update Identity Registry and Compliance Hub references subject to authorization |
| `AddAgent` / `RemoveAgent` | Delegate or revoke operational authority |
| `Roles` query | Read owner, issuer, and controller |
| `Validators` query | Read configured validator contracts |
| `Agents` query | Read delegated agents |

### Rule plugins and transfer limits

| Function | Purpose |
|---|---|
| `UpdateRulePlugins` | Configure additional rule-plugin references supported by the token model |
| `SetTransferLimit` | Configure transfer-limit policy |
| `RulePlugins` query | Read plugin configuration |
| `TransferLimit` query | Read current transfer limit |
| `ComplianceMetrics` query | Read token compliance-related metrics exposed by the contract |

### Real-world asset and issuance operations

| Function | Purpose |
|---|---|
| `CreateAsset` | Create the token's single underlying asset record |
| `IssueAsset` | Submit an asset issuance request |
| `ApproveIssue` | Approve an issuance request and mint through the protected mint core |
| `AssetInfo` query | Read the underlying asset record and tokenized accounting |

### Redemption operations

| Function | Purpose |
|---|---|
| `RequestRedemption` | Lock tokens and create a pending redemption request |
| `ApproveRedemption` | Approve redemption, burn supply, and update asset accounting |
| `CancelRedemption` | Allow cancellation of a pending request and refund locked tokens |
| `RejectRedemption` | Reject a pending request and refund locked tokens |
| `RedemptionRequests` query | Read redemption requests and their states |

### Attestations

| Function | Purpose |
|---|---|
| `AttachAttestation` | Attach supported attestation information to the applicable token/RWA record |

### On-chain governance

| Function | Purpose |
|---|---|
| `SetGovernanceConfig` | Set governance members and approval threshold |
| `SubmitGovProposal` | Submit a supported governed action |
| `ApproveGovProposal` | Record one unique approval per member |
| `ExecuteGovProposal` | Execute a proposal after reaching threshold |
| `GovConfig` query | Read governance members and threshold |
| `GovProposal` / `GovProposals` queries | Read one or multiple proposals |

Governance member lists reject duplicates, approvals are unique per member, replacing governance configuration clears the old member set, and unsupported governance actions are rejected.

---

## 9. Registry and compliance function catalogue

### TREX Factory

- `CreateToken`: deploy and connect a complete token suite, with per-token owner/issuer/controller and trusted issuer policy.
- `UpdateConfig`: update factory code IDs and supported deployment configuration.
- `UpdateAdmin`: transfer factory administration.
- `Config` query: read factory configuration.
- `Token` query: retrieve a deployed token by asset ID or supported key.
- `AllTokens` query: list cataloged tokenized assets.
- `AssetIdByContract` query: resolve a token contract to its factory asset ID.

### Identity Registry Storage

- `AddIdentity`: store wallet, identity contract, and country.
- `ModifyIdentity`: replace the identity linked to a wallet.
- `ModifyCountry`: update the registered country.
- `RemoveIdentity`: remove a wallet record.
- `BindIdentityRegistry` / `UnbindIdentityRegistry`: authorize or remove a token Identity Registry.
- `TransferOwnership`: transfer storage administration.
- Queries expose stored identity, country, linked registries, and owner.

### Identity Registry

- `RegisterIdentity`: enroll an investor wallet with identity and country.
- `UnregisterIdentity`: remove enrollment.
- `UpdateIdentity`: replace an investor identity reference.
- `UpdateCountry`: change the investor country.
- `BindIdentityStorage`: set the shared storage reference.
- `UpdateTrustedIssuers` / `UpdateClaimTopics`: change validator registry references.
- `UpdateOwner`: transfer registry control.
- `IsVerified`: evaluate all token-specific identity and claim rules.
- Queries expose identity records, membership, validator addresses, and configuration.

### OnChainID

- `AddClaim`: add or replace a claim for a topic and issuer.
- `RevokeClaim`: revoke a claim.
- `UpdateOwner`: transfer identity control.
- `ClaimsByTopic`: list claims for a topic.
- `HasValidClaim`: test whether a valid claim exists for a topic and issuer.

### Claim Topics Registry

- `SetRequiredTopics`: configure the complete required-topic set.
- `UpdateOwner`: transfer registry control.
- Queries expose required topics and owner.

### Trusted Issuers Registry

- `AddIssuer`: trust a provider for a non-empty set of topics.
- `UpdateIssuerTopics`: change the topics a provider may issue.
- `RemoveIssuer`: remove trust for a provider.
- `UpdateOwner`: transfer registry control.
- Queries expose provider topics, topic authorization, all issuers, and issuers trusted for a topic.

Duplicate issuer addition is rejected so the topic reverse index cannot retain stale authorization.

### Compliance Hub

- `BindToken` / `UnbindToken`: authorize a token for compliance callbacks.
- `SetIdentityRegistry`: configure the registry used for identity and country lookup.
- `SetAllowedCountries`: configure country eligibility.
- `SetPerAddressLimit`: configure the hub-level address limit.
- `AddModule` / `RemoveModule`: manage compliance modules; addition is restricted to pre-mint setup.
- `Created`, `Transferred`, `Destroyed`: authenticated token lifecycle callbacks.
- `UpdateOwner`: transfer compliance administration.
- `CanMint`: preflight a proposed issuance.
- `CanTransfer`: preflight a proposed transfer.
- Queries expose configuration, attached modules, module information, and token binding.

### Module administration

- Maximum balance: set limit, manage exemptions, bootstrap tracked balances where allowed, update owner/hub, query tracked balance and configuration.
- Maximum holders: set holder cap, bootstrap state where allowed, update owner/hub, query configuration and preflight results.
- Time lock: set unlock times, manage exemptions, update owner/hub, query configuration and preflight results.
- Transfer window: open/close window, manage exemptions, update owner/hub, query configuration and preflight results.
- Conditional transfer: approve/revoke transfer conditions, manage exemptions, update owner/hub, query approvals and preflight results.

All modules expose `CanTransfer`, `CanMint`, and module-identification information used by the Compliance Hub.

---

## 10. Asset catalog and marketplace capability

The factory provides the on-chain data required for an asset-discovery marketplace. For each deployed token it stores or exposes:

- sequential asset ID;
- token contract address;
- name and symbol;
- client reference ID;
- description;
- legal owner;
- optional metadata;
- deployment height/time marker;
- Identity Registry address;
- Trusted Issuers Registry address;
- Claim Topics Registry address;
- Compliance Hub address.

This supports marketplace cards, asset-detail pages, compliance summaries, ownership references, and navigation into an investor onboarding or allocation flow.

### Important commercial boundary

The current contracts provide **asset discovery and compliant token allocation**, not a complete cash-for-token exchange. They do not currently implement fiat payments, stablecoin purchase orders, escrow, subscription books, pricing curves, payment settlement, order matching, distributions, or secondary-market exchange settlement.

For a client presentation, the present feature should be described as an **on-chain tokenized-asset catalog and regulated issuance portal**. A full investment marketplace would require an additional offering/settlement contract layer or an approved off-chain payment workflow.

---

## 11. Frontend and API operating model

The frontend is role-based and can expose separate dashboards for:

- platform owner;
- token owner/issuer;
- controller/compliance operator;
- KYC provider;
- investor;
- public or connected-wallet marketplace.

The Next.js API layer wraps chain RPC queries, normalizes responses, and can prepare transaction messages. It is not a custody backend and should never hold user mnemonics or private keys. The connected browser wallet signs and broadcasts transactions directly to ZigChain.

```text
Browser dashboard
  |-- reads --> Next.js API route --> ZigChain RPC smart queries
  |-- signs --> Keplr/browser wallet --> ZigChain transaction broadcast
  +-- renders --> factory catalog + token/identity/compliance state
```

Because no indexer or application database is used, list views and historical analytics are limited to data directly queryable from contracts/RPC. For high-volume production analytics, reporting, notifications, document workflows, and long transaction histories, a read-only indexer may later be useful without changing custody or contract authority.

---

## 12. Security and control model

The implementation includes the following defensive controls:

- explicit role authorization for privileged functions;
- strict address validation, including optional address configuration;
- fail-closed identity, registry, and country evaluation;
- protected shared mint core across direct and RWA issuance paths;
- zero-amount and supply-cap checks;
- pause, freeze, and denylist controls;
- compliance preflight before token state changes;
- authenticated post-operation callbacks;
- strict module accounting rather than silent underflow correction;
- module attachment before first mint;
- verified/compliant destination requirement for wallet recovery;
- synchronized RWA asset accounting on mint and burn;
- refund paths for cancelled or rejected redemption;
- unique governance membership and approvals;
- atomic initial trusted-issuer configuration in factory deployment;
- explicit Identity Registry Storage binding by its owner.

The client must still apply operational security: hardware wallets or multisig for privileged roles, least-privilege role separation, tested upgrade/migration procedures, secured code IDs, monitoring, incident response, legal review, key recovery procedures, and an independent smart-contract audit before production.

---

## 13. Required deployment and configuration order

Use this order for every fresh environment:

1. Store all approved WASM binaries and record their code IDs.
2. Instantiate shared Identity Registry Storage.
3. Instantiate TREX Factory using the approved code IDs.
4. Deploy a token suite with explicit owner, issuer, controller, required topics, and trusted provider topic sets.
5. Explicitly bind the suite's Identity Registry in shared storage.
6. Confirm the factory-created module addresses, enabled-module list, initial limits, and Compliance Hub ownership.
7. Confirm every module points to the suite's Compliance Hub and is owned by the compliance agent.
8. Create investor OnChainID contracts and claims.
10. Register investor wallet, OnChainID, and country.
11. Confirm `IsVerified`, `CanMint`, and relevant query results.
12. Create the token's asset record.
13. Mint or approve issuance only after all preceding checks pass.
14. Test allowed and denied mint, transfer, recovery, pause, module, and redemption scenarios.

Critical rules:

- Do not use unsafe initial balances during deployment.
- Use the factory-managed per-suite module stack; never reuse one module instance across token suites.
- Use valid JSON arrays: addresses must be quoted, for example `["zig1..."]`.
- Provider-topic arrays must align with provider-address arrays.
- Each provider must have a non-empty, duplicate-free subset of required topics.
- Country codes must be quoted three-digit numeric strings.
- The token issuer, not the KYC provider, normally performs minting unless the same wallet was deliberately assigned both roles.

---

## 14. Recommended client demo scenario

1. Platform owner deploys a property token suite on behalf of Client A and assigns Client A's wallets as owner, issuer, and controller.
2. The suite requires topics `1` and `2` and trusts two KYC providers according to their approved topics.
3. The operator attaches maximum-balance, maximum-holder, time-lock, transfer-window, and conditional-transfer modules before issuance.
4. KYC Provider 1 verifies Investor Alice and issues the required claims to her OnChainID.
5. The Identity Registry operator registers Alice's wallet with country `586`.
6. The UI shows Alice as verified and compliant for this token.
7. The token issuer creates the asset record and mints an allocation to Alice.
8. A mint to an investor in a disallowed country is rejected before balances change.
9. A secondary transfer is first rejected by a closed window or missing conditional approval, then succeeds after the controller authorizes the required condition.
10. Alice requests redemption; the issuer approves it; supply and asset accounting decrease together.
11. The asset and suite addresses remain visible in the marketplace catalog and the full activity is recorded on-chain.

This demonstration proves identity enrollment, trusted claims, country controls, modular compliance, regulated issuance, transfer restrictions, redemption, and on-chain asset discovery.

---

## 15. Current boundaries and roadmap considerations

The following should be communicated clearly to clients:

- The system follows the ERC-3643 functional architecture but is a native CosmWasm implementation; it is not byte-for-byte or interface-identical to the Ethereum contracts.
- The OnChainID contract is a focused claim store for this platform, not a full ERC-734/ERC-735 implementation with every Ethereum identity feature.
- The current factory catalog is not yet a cash-settled primary or secondary marketplace.
- Each token contract currently models one underlying asset record.
- The direct-RPC frontend intentionally has no backend indexer, application database, custody service, or private-key storage.
- Complex document management, e-signatures, fiat rails, distributions, NAV/oracle feeds, corporate actions, tax reporting, and exchange order matching require additional integrations or contracts.
- Regulatory suitability depends on the asset, jurisdiction, legal structure, offering terms, and the client's licensed service providers; smart-contract controls do not replace legal compliance.
- Testnet success is not production assurance. Independent audit, threat modeling, load testing, operational runbooks, multisig configuration, and controlled mainnet deployment are required.

---

## 16. Client-facing summary

The Fracks engine provides the core on-chain infrastructure for a permissioned tokenization platform:

- configurable asset deployment;
- reusable investor identities with token-specific verification;
- multiple trusted KYC providers;
- country and modular compliance;
- controlled issuance and transfers;
- supply caps and administrative safeguards;
- wallet recovery and regulated intervention;
- asset issuance and redemption workflows;
- on-chain governance;
- a factory-backed asset catalog;
- direct wallet-to-blockchain frontend integration.

It is suitable as the regulated token engine beneath a client's branded tokenization portal. Production launch should proceed only after client-specific legal design, operational role assignment, formal audit, and mainnet deployment controls are complete.

---

## 17. Glossary

| Term | Meaning |
|---|---|
| CW-3643 | This project's CosmWasm implementation of the permissioned-token concepts associated with ERC-3643 |
| Token suite | The token plus its identity, claim, trusted issuer, and compliance contracts |
| OnChainID | The smart contract representing an investor identity and its claims |
| Claim topic | Numeric category of evidence required by a token policy |
| Trusted issuer | KYC/claim provider authorized by a token for specified topics |
| Identity Registry | Token-specific verification gateway for registered investors |
| Identity Registry Storage | Shared wallet-to-identity and country data store |
| Compliance Hub | Contract coordinating country, limit, and module checks |
| Compliance module | Pluggable contract enforcing a specific restriction |
| Preflight | Read-only eligibility check performed before changing token state |
| Callback | Authenticated state update sent after a successful token operation |
| Asset record | On-chain information and accounting for the real-world asset represented by a token |
| Redemption | Process of surrendering/burning tokens in return for the off-chain asset benefit defined by offering terms |

