import { attachDatabasePool } from "@vercel/functions";
import pg from "pg";
import type { Config } from "./config.ts";

export type Queryable = Pick<pg.Pool, "query">;

export const makePool = ({ databaseUrl, environment }: Pick<Config, "databaseUrl" | "environment">): pg.Pool => {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 3, connectionTimeoutMillis: 8000, idleTimeoutMillis: 5000, statement_timeout: 15_000 });
  // An idle connection that the server closes must not end the whole process.
  pool.on("error", () => {});
  if (environment === "production") attachDatabasePool(pool);
  return pool;
};

export const transaction = async <T>(pool: pg.Pool, work: (tx: pg.PoolClient) => Promise<T>): Promise<T> => {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((lost: Error) => { broken = lost; });
    throw error;
  } finally {
    client.release(broken);
  }
};

export const isDuplicate = (error: unknown, constraint?: string): boolean => {
  const { code, constraint: hit } = error as { code?: string; constraint?: string };
  return code === "23505" && (constraint === undefined || hit === constraint);
};

/** The database could not be reached, as opposed to a query that is wrong. */
export const isDatabaseDown = (error: unknown): boolean => {
  const { code = "", message = "" } = (error ?? {}) as { code?: string; message?: string };
  return /^(ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EPIPE|08...|53[23]00|57P0[123])$/.test(code) || /^(timeout exceeded when trying to connect|Connection terminated)/.test(message);
};
