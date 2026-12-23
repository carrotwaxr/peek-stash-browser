/**
 * The server default theme migration turns a stored `peek` into no choice:
 * browsers had saved it for users who never picked a theme. Any other stored
 * theme was picked, so it stays.
 */
import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { isAtomicMigration } from "../../initializers/migrations.js";

const sql = readFileSync(
  new URL(
    "../../prisma/migrations/20261222000100_server_default_theme/migration.sql",
    import.meta.url
  ),
  "utf8"
);

describe("migration server_default_theme", () => {
  it("is atomic", () => {
    expect(isAtomicMigration(sql)).toBe(true);
  });

  it("clears exactly the stored peek choices", () => {
    expect(sql.match(/^UPDATE .*$/gm)).toEqual([
      `UPDATE "User" SET "theme" = NULL WHERE "theme" = 'peek';`,
    ]);
  });
});
