BEGIN;
SET LOCAL lock_timeout = '5s';

-- A seleção vale só para os materiais da central. A galeria do site permanece intacta.
ALTER TABLE "Promotion"
  ADD COLUMN "hiddenPhotos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "selectedPhotos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
COMMIT;
