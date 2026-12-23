import { readFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import vercel from "../../../vercel.json" with { type: "json" };
import { DIRECTORY, SITE_IDS } from "../../src/platform/directory.ts";

const RULES = vercel.headers.map(({ source, headers }) => ({ path: new RegExp(`^${source}$`), headers }));
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
/** The rules in vercel.json name the public addresses. On this computer the sites have others. */
const here = (value: string) => SITE_IDS.reduce((text, id) => text.replaceAll(DIRECTORY.production[id].origin, DIRECTORY.local[id].origin), value);

/** The headers vercel.json gives to one path. */
export const headersFor = (pathname: string, environment: "local" | "production"): [string, string][] =>
  RULES.filter(rule => rule.path.test(pathname)).flatMap(({ headers }) => headers.map(({ key, value }) => [key, environment === "local" ? here(value) : value] as [string, string]));

/** Serves a built folder the way it is served online: the same files at the same paths, under the same headers, and packed. */
export const pagesIn = (folder: string) => async (request: Request): Promise<Response> => {
  const { pathname, origin } = new URL(request.url), headers = headersFor(pathname, "local");
  if (/^\/(door|desk)$/.test(pathname)) return new Response(null, { status: 307, headers: [["Location", `${origin}${pathname}/`]] });
  const file = path.join(folder, pathname, pathname.endsWith("/") ? "index.html" : ""), body = request.method === "GET" || request.method === "HEAD" ? await readFile(file).catch(() => null) : null;
  if (!body) return new Response("Not found", { status: 404, headers });
  const packed = /\bgzip\b/.test(request.headers.get("Accept-Encoding") ?? "") && !/\.(png|woff2)$/.test(file);
  return new Response(packed ? gzipSync(body) : body, { headers: [...headers, ["Content-Type", `${TYPES[path.extname(file)] ?? "text/plain"}; charset=utf-8`], ...(packed ? [["Content-Encoding", "gzip"] as [string, string]] : [])] });
};
