BEGIN;
SET LOCAL lock_timeout = '5s';
-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "firstReplyAt" TIMESTAMP(3),
ADD COLUMN     "intent" TEXT NOT NULL DEFAULT 'duvida',
ADD COLUMN     "nextAt" TIMESTAMP(3),
ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "period" TEXT NOT NULL DEFAULT 'qualquer',
ADD COLUMN     "protocol" TEXT,
ADD COLUMN     "requestId" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'site',
ADD COLUMN     "stage" TEXT NOT NULL DEFAULT 'novo',
ADD COLUMN     "test" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "LeadAccess" (
    "id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "inviteHash" TEXT,
    "inviteUntil" TIMESTAMP(3),
    "userId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "disabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "LeadAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadSession" (
    "digest" TEXT NOT NULL,
    "accessId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeadSession_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "LeadEvent" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "actorId" TEXT,
    "stage" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeadAlert" (
    "leadId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "dueAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "LeadAlert_pkey" PRIMARY KEY ("leadId")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeadAccess_role_key" ON "LeadAccess"("role");

-- CreateIndex
CREATE UNIQUE INDEX "LeadAccess_inviteHash_key" ON "LeadAccess"("inviteHash");

-- CreateIndex
CREATE UNIQUE INDEX "LeadAccess_userId_key" ON "LeadAccess"("userId");

-- CreateIndex
CREATE INDEX "LeadSession_expiresAt_idx" ON "LeadSession"("expiresAt");

-- CreateIndex
CREATE INDEX "LeadEvent_leadId_createdAt_idx" ON "LeadEvent"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "LeadAlert_sentAt_dueAt_idx" ON "LeadAlert"("sentAt", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_protocol_key" ON "Lead"("protocol");

-- CreateIndex
CREATE UNIQUE INDEX "Lead_requestId_key" ON "Lead"("requestId");

-- CreateIndex
CREATE INDEX "Lead_stage_nextAt_idx" ON "Lead"("stage", "nextAt");

-- AddForeignKey
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "LeadAccess"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadAccess" ADD CONSTRAINT "LeadAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadSession" ADD CONSTRAINT "LeadSession_accessId_fkey" FOREIGN KEY ("accessId") REFERENCES "LeadAccess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadEvent" ADD CONSTRAINT "LeadEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "LeadAccess"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeadAlert" ADD CONSTRAINT "LeadAlert_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
