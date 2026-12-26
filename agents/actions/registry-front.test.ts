import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { REGISTRY_IDS } from "../../backend/src/platform/directory.ts";
import { startSites, type Sites } from "../../backend/tests/harness.ts";
import { browserAt, use } from "../tests/browser.ts";
import { frontActions } from "./registry-front.js";

let sites: Sites<(typeof REGISTRY_IDS)[number]>;
before(async () => { sites = await startSites(REGISTRY_IDS); });
after(() => sites.stop());

test("every registry's agent reads the same rules as its page, without a seat", async () => {
  for (const id of REGISTRY_IDS) {
    const { call, visitor } = browserAt(sites, id), { ok, ...policy } = await use(frontActions(call), "read_policy"), page = (await visitor.get("/policy")).body;
    assert.deepEqual([ok, Object.keys(policy)], [true, ["registry", "version", "language", "facts", "sections", "demo_note"]]);
    assert.deepEqual([policy.registry, policy.version, policy.facts], [page.name, page.version, page.facts], id);
    // Rules in another language come with the English the registry wrote itself, so no agent has to translate them on its own.
    assert.deepEqual(policy.sections, page.sections.map(({ id, title, text, title_en, text_en }: Record<string, string>) => ({ id, title, text, ...(page.language !== "en" && { title_en, text_en }) })), id);
  }
});

test("a registry that is away says so", async () => {
  const { call, wire } = browserAt(sites, "reg-1");
  wire.cut = true;
  assert.deepEqual(await use(frontActions(call), "read_policy"), { ok: false, reason: "offline" });
});
