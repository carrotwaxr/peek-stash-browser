PRAGMA foreign_keys=OFF;
BEGIN;
ALTER TABLE "User" ADD COLUMN "hiddenSections" JSONB;
ALTER TABLE "User" ADD COLUMN "sectionOrder" JSONB;
COMMIT;
PRAGMA foreign_keys=ON;
