// Writes contract/home.openapi.json and contract/registry.openapi.json from the routes themselves. With --check it only compares.
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/platform/config.ts";
import { createSite } from "../src/platform/site.ts";
import { keep } from "./lib/keep.ts";

type Operation = { responses: Record<string, { description?: string }>; security?: Record<string, string[]>[] };
const KEYS = {
  seat: { type: "apiKey", in: "cookie", name: "seat-<site id>", description: "A page's place at one site, set by POST /api/v1/seats. There are no accounts." },
  signature: {
    type: "apiKey", in: "header", name: "X-Site-Signature",
    description: "Another site signs its request with its Ed25519 key, base64url. Signed text, one line each: nof2-v1, method, path with query, X-Site-Time in Unix seconds, X-Site (the sender), the receiver, SHA-256 of the body in base64url. X-Site and X-Site-Time go along as headers.",
  },
} as const;
/** Every refusal is declared where its route is, so the kind of key a route wants can be read from there. */
const keyFor = ({ responses }: Operation) => { const refused = responses[401]?.description ?? ""; return refused.includes("no-seat") ? "seat" : refused.includes("bad-signature") ? "signature" : undefined; };

for (const [kind, id, title] of [["home", "home-a", "A family home"], ["registry", "reg-1", "A registry"]] as const) {
  // The database is never asked for anything here.
  const app = createApp(createSite(loadConfig({ SITE_ID: id, DATABASE_URL: "postgres://nobody@127.0.0.1:1/none" })));
  const contract = app.getOpenAPI31Document({ openapi: "3.1.0", info: { title: `N of 2: ${title}`, version: "1", license: { name: "Apache-2.0", url: "https://www.apache.org/licenses/LICENSE-2.0" } } });
  for (const operation of Object.values(contract.paths ?? {}).flatMap(path => Object.values(path) as Operation[])) { const key = keyFor(operation); if (key) operation.security = [{ [key]: [] }]; }
  contract.components = { ...contract.components, securitySchemes: KEYS };
  keep(`contract/${kind}.openapi.json`, `${JSON.stringify(contract, null, 2)}\n`);
}
