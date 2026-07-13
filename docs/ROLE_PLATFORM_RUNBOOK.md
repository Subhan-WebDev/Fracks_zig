# Role Platform Runbook

This application uses the backend for accounts, approvals, private workflow data,
document references, and audit records. Wallets sign every ZigChain mutation.
The backend never stores mnemonics or private keys.

Payment and marketplace listing settlement are intentionally out of scope in this
release. The purchase record retains a neutral settlement status for a later
fiat, stablecoin, or DvP integration.

## Local setup

1. Start PostgreSQL:

   ```sh
   docker compose up -d db
   ```

2. Configure `backend/.env`:

   ```env
   DATABASE_URL=postgresql://postgres:1234@localhost:5082/rwaPlatformDB?schema=public
   JWT_ACCESS_SECRET=replace-me
   JWT_REFRESH_SECRET=replace-me-too
   JWT_ACCESS_EXPIRES_IN=15m
   JWT_REFRESH_EXPIRES_IN=7d
   FACTORY_CONTRACT_ADDRESS=zig1j2rlxne0yuce8akduv90dtaa4xy2ect5y5pfm565kenm7v3ym4zqs0hmge
   CHAIN_ID=zig-test-2
   PLATFORM_ADMIN_EMAIL=admin@example.com
   PLATFORM_ADMIN_PASSWORD=replace-me
   PLATFORM_ADMIN_WALLET=zig1...
   ```

3. Apply the database migration and create the first platform owner:

   ```sh
   cd backend
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```

4. Start API and confirmation indexer in separate terminals:

   ```sh
   cd backend
   npm run start:dev
   ```

   ```sh
   cd backend
   npm run indexer:dev
   ```

5. Start the frontend:

   ```sh
   cd frontend
   npm run dev
   ```

Open `/operations` after signing in. Connect the wallet bound to the account
before any on-chain action.

## End-to-end workflow

### Personnel onboarding

1. Register/sign in and open `/onboarding`.
2. Choose token issuer, KYC provider, or compliance agent.
3. Submit organization, jurisdiction, capability, country, and claim-topic data.
4. Platform owner reviews the request in `/operations`.
5. Approval activates the organization and role. Provider approvals also create
   the selectable provider profile tied to its wallet.
6. The approved user signs in again (or refreshes the JWT) to receive the role in
   the access token.

### Token issuer

1. Open `/issuer/apply`.
2. Select the approved issuer organization.
3. Enter asset/token details, token roles, minting cap, required claim topics,
   allowed countries, approved KYC provider, and approved compliance agent.
4. Configure initial max-balance and max-holder modules.
5. Submit. The application becomes `SUBMITTED`.
6. Platform owner approves it to `APPROVED_FOR_DEPLOYMENT`.
7. Platform owner connects the factory-admin wallet and signs the generated
   `create_token` intent.
8. The API stores the transaction as `PENDING`; the indexer confirms it and
   changes the application to `DEPLOYED`.

Every deployment uses the factory's per-suite compliance module instances.
The professional UI does not attach arbitrary predeployed module addresses.

### Investor

1. Create OnChainID in `/identity`.
2. Open `/investor/onboarding` and save wallet, OnChainID, ISO numeric country,
   reusable KYC details, and document storage references.
3. Open `/investor/request`, choose a deployed token, and enter base-unit amount.
4. The backend snapshots the KYC profile and compares indexed claim topics with
   the token's required topics.
5. If claims are missing, one task per missing topic is routed to its selected
   provider. If all valid claims already exist, the request goes directly to the
   issuer queue.

### KYC provider

1. Sign in with the approved provider account and connect its approved wallet.
2. Open `/operations`.
3. Review assigned investor evidence for the specific token request/topic.
4. Reject with a reason, or approve with an opaque evidence reference and expiry.
5. Approval produces an `add_claim` wallet transaction.
6. Only indexer confirmation marks that topic approved. When every required topic
   is confirmed, the purchase moves to `PENDING_ISSUER_REVIEW`.

### Token issuer allocation

1. Open the investor purchase queue in `/operations`.
2. For `PENDING_ISSUER_REVIEW`, sign registration in that token suite's Identity
   Registry using the investor's OnChainID and country.
3. Indexer confirmation changes the request to `IDENTITY_REGISTERED`.
4. Sign the mint transaction. The token contract independently checks identity
   and compliance.
5. Indexer confirmation changes the request to `COMPLETED`; balances are then
   refreshed by the normal token indexer.

## Trust boundaries

- JWT roles control platform screens and workflow APIs.
- Contract roles still control actual on-chain authority.
- Backend transaction intents do not bypass contract authorization.
- A submitted hash never advances state by itself; the indexer must confirm code
  zero and records the block, log, and events.
- KYC evidence remains off-chain. Only topic, issuer, opaque evidence reference,
  and optional expiry are written on-chain.
- Investor country is stored with the profile and passed to each token Identity
  Registry; token compliance remains the final enforcement layer.
