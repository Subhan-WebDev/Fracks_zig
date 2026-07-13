CREATE TABLE "PlatformDocument" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlatformDocument_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformDocument_storageKey_key" ON "PlatformDocument"("storageKey");
CREATE INDEX "PlatformDocument_ownerUserId_scope_idx" ON "PlatformDocument"("ownerUserId", "scope");
ALTER TABLE "PlatformDocument" ADD CONSTRAINT "PlatformDocument_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvestorProfile"
ADD COLUMN "phoneNumber" TEXT,
ADD COLUMN "occupation" TEXT,
ADD COLUMN "sourceOfFunds" TEXT,
ADD COLUMN "governmentIdType" TEXT,
ADD COLUMN "governmentIdNumber" TEXT;