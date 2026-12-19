BEGIN;
SET LOCAL lock_timeout = '5s';

-- Preservar a carteira existente. Novos cadastros são privados por padrão.
ALTER TABLE "Property" ADD COLUMN "siteVisible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Property" ALTER COLUMN "siteVisible" SET DEFAULT false;

-- CreateTable
CREATE TABLE "Promotion" (
    "propertyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "initialNote" TEXT,
    "initialSlug" TEXT,
    "initialVersion" TEXT,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "approvedVersion" TEXT,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "channels" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cep" TEXT NOT NULL DEFAULT '',
    "financing" TEXT NOT NULL DEFAULT 'desconhecido',
    "usefulArea" DOUBLE PRECISION,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("propertyId")
);

-- CreateTable
CREATE TABLE "PromotionTarget" (
    "propertyId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "simulatedVersion" TEXT,
    "externalUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromotionTarget_pkey" PRIMARY KEY ("propertyId","channel")
);

-- CreateTable
CREATE TABLE "PromotionEvent" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "actorId" TEXT,
    "label" TEXT NOT NULL,
    "snapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromotionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Promotion_code_key" ON "Promotion"("code");

-- CreateIndex
CREATE INDEX "PromotionEvent_propertyId_createdAt_idx" ON "PromotionEvent"("propertyId", "createdAt");

-- AddForeignKey
ALTER TABLE "PromotionTarget" ADD CONSTRAINT "PromotionTarget_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Promotion"("propertyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionEvent" ADD CONSTRAINT "PromotionEvent_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Promotion"("propertyId") ON DELETE RESTRICT ON UPDATE CASCADE;


COMMIT;
