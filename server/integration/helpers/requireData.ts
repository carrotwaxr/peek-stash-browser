/**
 * Data a test needs that the live test Stash may not hold.
 *
 * The replay library is built to hold all of it, so a replay run fails when
 * it is missing. A live run (`npm run test:integration`) skips the test, and
 * the run's summary names what was missing.
 *
 * Read `value` from the synced tables or the configured instances, never from
 * the answer under test: a broken endpoint would then skip instead of fail.
 */
import type { TestContext } from "vitest";
import prisma from "../../prisma/singleton.js";

/** `value`, or the test ends: `0`, `""` and `false` count as missing too. */
export function requireData<T>(
  ctx: Pick<TestContext, "skip">,
  value: T,
  what: string
): NonNullable<T> {
  if (value) return value;
  if (process.env.STASH_REPLAY === "1") {
    throw new Error(`The replay library must have ${what}`);
  }
  return ctx.skip(`the test Stash lacks ${what}`);
}

/** The first number of a `SELECT COUNT(*) AS n` statement. */
export async function countRows(
  sql: string,
  ...params: unknown[]
): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<Array<{ n: bigint | number }>>(
    sql,
    ...params
  );
  return Number(rows[0]?.n ?? 0);
}
