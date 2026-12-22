import type { SiteId } from "../../src/platform/directory.ts";

/** The Postgres on this computer: compose.yaml starts one on this port. */
export const LOCAL_POSTGRES = process.env.LOCAL_POSTGRES_URL || "postgres://postgres:postgres@127.0.0.1:55432/postgres";

export const isThisComputer = (url: string): boolean => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);

/** Every local site has its own database and its own login, as it does online. */
export const localDatabase = (id: SiteId) => {
  const name = `nof2_${id.replace("-", "_")}`, url = new URL(LOCAL_POSTGRES);
  Object.assign(url, { username: name, password: "nof2", pathname: `/${name}` });
  return { name, password: "nof2", url: url.href };
};
