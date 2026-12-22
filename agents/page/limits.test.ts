import assert from "node:assert/strict";
import { test } from "node:test";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { raiseLimits } from "./limits.js";

test("one message may ask every registry there is room for, or settle terms in four rounds, within three minutes", async () => {
  const engine: any = new Engine({ originUrl: "http://localhost:4103/desk" }), seen: any[] = [];
  raiseLimits(engine);
  const make = engine._makeCtx;
  engine._makeCtx = (context: any) => { const made = make(context); seen.push({ ...context.composition, left: context.composition.deadline - Date.now() }); return made; };
  const llm = { baseUrl: "http://localhost:4103/api/llm/v1", chat: async () => ({ content: "Done.", toolCalls: [] }) };
  engine.top = { base: "http://localhost:4103/desk", manifest: {}, llm, network: new AgentNetwork({ tools: [{ name: "clerk", function: { description: "Helps." }, instructions: "Help.", tools: [] }] }, "desk") };
  assert.equal((await engine.runTurn("Settle the terms.")).text, "Done.");
  const [first] = seen, { deadline } = first;
  assert.deepEqual([first.maxRemoteCalls, first.maxCallsPerPeer], [9, 4]);
  assert.ok(first.left > 175_000 && first.left <= 180_000, `${first.left} ms left`);

  // A partner network shares the message's limits. It must not get more time again and again.
  engine._makeCtx({ ...engine.top, composition: first, isTop: false });
  assert.equal(seen[1].deadline, deadline);
});
