ALTER TABLE "PlatformDocument"
ADD COLUMN "storageProvider" TEXT NOT NULL DEFAULT 'local';

ALTER TABLE "PurchaseRequest"
ADD COLUMN "mintBalanceBefore" TEXT,
ADD COLUMN "mintIntentAt" TIMESTAMP(3);
