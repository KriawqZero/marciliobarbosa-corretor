BEGIN; SET LOCAL lock_timeout = '5s';
-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "hideArea" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PropertyImage" ADD COLUMN     "hidden" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Promotion" ADD COLUMN     "approvedForRelease" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "releaseSummary" TEXT;

-- AlterTable
ALTER TABLE "PromotionTarget" ADD COLUMN     "publishedVersion" TEXT;

COMMIT;
