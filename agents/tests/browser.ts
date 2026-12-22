import { readFileSync } from "node:fs";
import type { SiteId } from "../../backend/src/platform/directory.ts";
import type { Sites } from "../../backend/tests/harness.ts";
import { samplesFor } from "../build.mjs";
import { apiOver } from "../page/api.js";

/** What a page of one site needs from its browser. The server behind it is the real one, and so are the files. */
export const browserAt = (sites: Sites<any>, id: SiteId) => {
  const visitor = sites.visitor(id), sent: { method: string; path: string }[] = [], wire = { cut: false, loseAnswer: false };
  const call = apiOver(async (path: string, { method, body, headers }: { method: string; body?: string; headers: Record<string, string> }) => {
    if (wire.cut) throw new TypeError("fetch failed");
    sent.push({ method, path: path.replace("/api/v1", "") });
    const answer = await visitor.call(method, path, body, headers);
    if (wire.loseAnswer) throw new TypeError("fetch failed");
    return new Response(answer.text || null, { status: answer.status, headers: answer.headers });
  });
  const file = async (name: string) => {
    if (wire.cut) throw new TypeError("fetch failed");
    return name === "samples.json" ? samplesFor(id) : JSON.parse(readFileSync(new URL(`../page/${name}`, import.meta.url), "utf8"));
  };
  return { call, file, visitor, sent, wire };
};

/** Runs one action the way the runtime does, with the private values it may read. */
export const use = (actions: { name: string; execute: (args: any, context: any) => Promise<any> }[], name: string, args: object = {}, slyData: object = {}) => {
  const action = actions.find(one => one.name === name);
  if (!action) throw new Error(`no action ${name}`);
  return action.execute(args, { slyData });
};
