PRAGMA foreign_keys=OFF;
BEGIN;
ALTER TABLE "ServerSettings" ADD COLUMN "displayName" TEXT;
ALTER TABLE "ServerSettings" ADD COLUMN "logo" TEXT;
COMMIT;
PRAGMA foreign_keys=ON;
