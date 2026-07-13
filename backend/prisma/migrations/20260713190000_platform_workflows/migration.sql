-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "jurisdiction" TEXT,
    "registrationNumber" TEXT,
    "website" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "ownerUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganizationMember" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "roles" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OnboardingRequest" (
    "id" TEXT NOT NULL,
    "applicantUserId" TEXT NOT NULL,
    "organizationId" TEXT,
    "requestedRole" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "profile" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderProfile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "supportedTopics" INTEGER[],
    "supportedCountries" TEXT[],
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestorProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "onchainIdAddress" TEXT,
    "countryCode" TEXT NOT NULL,
    "fullLegalName" TEXT,
    "email" TEXT,
    "dateOfBirth" TEXT,
    "nationality" TEXT,
    "residentialCountry" TEXT,
    "address" JSONB,
    "documentMetadata" JSONB,
    "kycProfileStatus" TEXT NOT NULL DEFAULT 'INCOMPLETE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestorProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetApplication" (
    "id" TEXT NOT NULL,
    "applicantUserId" TEXT NOT NULL,
    "issuerOrganizationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "referenceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "decimals" INTEGER NOT NULL DEFAULT 6,
    "assetCategory" TEXT,
    "description" TEXT NOT NULL,
    "legalOwner" TEXT NOT NULL,
    "tokenOwner" TEXT NOT NULL,
    "tokenIssuer" TEXT NOT NULL,
    "tokenController" TEXT NOT NULL,
    "complianceAgentWallet" TEXT NOT NULL,
    "metadata" JSONB,
    "requiredClaimTopics" INTEGER[],
    "complianceConfig" JSONB NOT NULL,
    "initialSupply" TEXT,
    "initialHolder" TEXT,
    "mintingCap" TEXT,
    "documentMetadata" JSONB,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "rejectionReason" TEXT,
    "deploymentTxHash" TEXT,
    "deployedFactoryAssetId" INTEGER,
    "deployedTokenContract" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetApplicationProvider" (
    "id" TEXT NOT NULL,
    "assetApplicationId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "claimTopics" INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetApplicationProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseRequest" (
    "id" TEXT NOT NULL,
    "investorUserId" TEXT NOT NULL,
    "investorProfileId" TEXT NOT NULL,
    "assetApplicationId" TEXT NOT NULL,
    "amount" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "kycSnapshot" JSONB NOT NULL,
    "missingClaimTopics" INTEGER[],
    "settlementStatus" TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    "settlementReference" TEXT,
    "identityTxHash" TEXT,
    "mintTxHash" TEXT,
    "rejectionReason" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimReviewTask" (
    "id" TEXT NOT NULL,
    "purchaseRequestId" TEXT NOT NULL,
    "providerProfileId" TEXT NOT NULL,
    "topic" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedByUserId" TEXT,
    "evidenceReference" TEXT,
    "expiresAt" TIMESTAMP(3),
    "claimTxHash" TEXT,
    "rejectionReason" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClaimReviewTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChainTransaction" (
    "id" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "chainId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "actorWallet" TEXT NOT NULL,
    "expectedContract" TEXT,
    "expectedMessage" JSONB,
    "blockHeight" INTEGER,
    "code" INTEGER,
    "rawLog" TEXT,
    "assetApplicationId" TEXT,
    "purchaseRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChainTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChainEvent" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "eventIndex" INTEGER NOT NULL,
    "eventType" TEXT NOT NULL,
    "contractAddress" TEXT,
    "attributes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChainEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndexerCheckpoint" (
    "id" TEXT NOT NULL,
    "chainId" TEXT NOT NULL,
    "lastHeight" INTEGER NOT NULL DEFAULT 0,
    "lastBlockHash" TEXT,
    "lastIndexedAt" TIMESTAMP(3),
    "error" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexerCheckpoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Organization_ownerUserId_idx" ON "Organization"("ownerUserId");

-- CreateIndex
CREATE INDEX "Organization_type_status_idx" ON "Organization"("type", "status");

-- CreateIndex
CREATE INDEX "OrganizationMember_userId_idx" ON "OrganizationMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationMember_organizationId_userId_key" ON "OrganizationMember"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "OnboardingRequest_status_requestedRole_idx" ON "OnboardingRequest"("status", "requestedRole");

-- CreateIndex
CREATE INDEX "OnboardingRequest_applicantUserId_idx" ON "OnboardingRequest"("applicantUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderProfile_organizationId_key" ON "ProviderProfile"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderProfile_walletAddress_key" ON "ProviderProfile"("walletAddress");

-- CreateIndex
CREATE INDEX "ProviderProfile_kind_status_idx" ON "ProviderProfile"("kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "InvestorProfile_userId_key" ON "InvestorProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "InvestorProfile_walletAddress_key" ON "InvestorProfile"("walletAddress");

-- CreateIndex
CREATE UNIQUE INDEX "InvestorProfile_onchainIdAddress_key" ON "InvestorProfile"("onchainIdAddress");

-- CreateIndex
CREATE INDEX "InvestorProfile_onchainIdAddress_idx" ON "InvestorProfile"("onchainIdAddress");

-- CreateIndex
CREATE UNIQUE INDEX "AssetApplication_deploymentTxHash_key" ON "AssetApplication"("deploymentTxHash");

-- CreateIndex
CREATE UNIQUE INDEX "AssetApplication_deployedTokenContract_key" ON "AssetApplication"("deployedTokenContract");

-- CreateIndex
CREATE INDEX "AssetApplication_status_submittedAt_idx" ON "AssetApplication"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "AssetApplication_applicantUserId_idx" ON "AssetApplication"("applicantUserId");

-- CreateIndex
CREATE INDEX "AssetApplication_issuerOrganizationId_idx" ON "AssetApplication"("issuerOrganizationId");

-- CreateIndex
CREATE INDEX "AssetApplicationProvider_providerProfileId_idx" ON "AssetApplicationProvider"("providerProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetApplicationProvider_assetApplicationId_providerProfile_key" ON "AssetApplicationProvider"("assetApplicationId", "providerProfileId");

-- CreateIndex
CREATE INDEX "PurchaseRequest_status_submittedAt_idx" ON "PurchaseRequest"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "PurchaseRequest_investorUserId_idx" ON "PurchaseRequest"("investorUserId");

-- CreateIndex
CREATE INDEX "PurchaseRequest_assetApplicationId_idx" ON "PurchaseRequest"("assetApplicationId");

-- CreateIndex
CREATE INDEX "ClaimReviewTask_providerProfileId_status_idx" ON "ClaimReviewTask"("providerProfileId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ClaimReviewTask_purchaseRequestId_topic_key" ON "ClaimReviewTask"("purchaseRequestId", "topic");

-- CreateIndex
CREATE UNIQUE INDEX "ChainTransaction_txHash_key" ON "ChainTransaction"("txHash");

-- CreateIndex
CREATE INDEX "ChainTransaction_status_createdAt_idx" ON "ChainTransaction"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ChainTransaction_assetApplicationId_idx" ON "ChainTransaction"("assetApplicationId");

-- CreateIndex
CREATE INDEX "ChainTransaction_purchaseRequestId_idx" ON "ChainTransaction"("purchaseRequestId");

-- CreateIndex
CREATE INDEX "ChainEvent_eventType_contractAddress_idx" ON "ChainEvent"("eventType", "contractAddress");

-- CreateIndex
CREATE UNIQUE INDEX "ChainEvent_transactionId_eventIndex_key" ON "ChainEvent"("transactionId", "eventIndex");

-- CreateIndex
CREATE UNIQUE INDEX "IndexerCheckpoint_chainId_key" ON "IndexerCheckpoint"("chainId");

-- AddForeignKey
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingRequest" ADD CONSTRAINT "OnboardingRequest_applicantUserId_fkey" FOREIGN KEY ("applicantUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingRequest" ADD CONSTRAINT "OnboardingRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnboardingRequest" ADD CONSTRAINT "OnboardingRequest_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderProfile" ADD CONSTRAINT "ProviderProfile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestorProfile" ADD CONSTRAINT "InvestorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetApplication" ADD CONSTRAINT "AssetApplication_applicantUserId_fkey" FOREIGN KEY ("applicantUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetApplication" ADD CONSTRAINT "AssetApplication_issuerOrganizationId_fkey" FOREIGN KEY ("issuerOrganizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetApplication" ADD CONSTRAINT "AssetApplication_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetApplicationProvider" ADD CONSTRAINT "AssetApplicationProvider_assetApplicationId_fkey" FOREIGN KEY ("assetApplicationId") REFERENCES "AssetApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetApplicationProvider" ADD CONSTRAINT "AssetApplicationProvider_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_investorUserId_fkey" FOREIGN KEY ("investorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_investorProfileId_fkey" FOREIGN KEY ("investorProfileId") REFERENCES "InvestorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequest" ADD CONSTRAINT "PurchaseRequest_assetApplicationId_fkey" FOREIGN KEY ("assetApplicationId") REFERENCES "AssetApplication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimReviewTask" ADD CONSTRAINT "ClaimReviewTask_purchaseRequestId_fkey" FOREIGN KEY ("purchaseRequestId") REFERENCES "PurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimReviewTask" ADD CONSTRAINT "ClaimReviewTask_providerProfileId_fkey" FOREIGN KEY ("providerProfileId") REFERENCES "ProviderProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClaimReviewTask" ADD CONSTRAINT "ClaimReviewTask_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChainTransaction" ADD CONSTRAINT "ChainTransaction_assetApplicationId_fkey" FOREIGN KEY ("assetApplicationId") REFERENCES "AssetApplication"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChainTransaction" ADD CONSTRAINT "ChainTransaction_purchaseRequestId_fkey" FOREIGN KEY ("purchaseRequestId") REFERENCES "PurchaseRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChainEvent" ADD CONSTRAINT "ChainEvent_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "ChainTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

