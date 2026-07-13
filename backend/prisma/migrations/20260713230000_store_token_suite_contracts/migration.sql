ALTER TABLE "Asset"
ADD COLUMN "identityRegistry" TEXT,
ADD COLUMN "trustedIssuersRegistry" TEXT,
ADD COLUMN "claimTopicsRegistry" TEXT,
ADD COLUMN "complianceContract" TEXT,
ADD COLUMN "complianceModules" JSONB,
ADD COLUMN "tokenOwner" TEXT,
ADD COLUMN "tokenIssuer" TEXT,
ADD COLUMN "tokenController" TEXT;
