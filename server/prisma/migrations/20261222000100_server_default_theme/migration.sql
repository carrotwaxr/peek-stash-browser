-- Server-wide settings, one row (id 1), created when an admin first saves one.
-- "defaultTheme" is the theme of every user who has not chosen one: a built-in
-- key or an admin's own "custom-<id>"; NULL is peek.
-- Until now each browser saved the theme it had painted as the user's choice,
-- so a stored 'peek' mostly means "never chose". It becomes no choice, which
-- still shows peek until an admin sets a default.
PRAGMA foreign_keys=OFF;
BEGIN;
CREATE TABLE "ServerSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1,
    "defaultTheme" TEXT,
    "updatedAt" DATETIME NOT NULL
);
UPDATE "User" SET "theme" = NULL WHERE "theme" = 'peek';
COMMIT;
PRAGMA foreign_keys=ON;
