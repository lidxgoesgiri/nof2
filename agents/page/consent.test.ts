import assert from "node:assert/strict";
import { test } from "node:test";
import { Engine } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { askTogether } from "./consent.js";
import { raiseLimits } from "./limits.js";

const WORDS = "Do you share questions with companies?", SIX = ["Aster", "Birch", "Cedar", "Dahlia", "Elm", "Fern"], HOMES = ["Asker", "Listed"];
const front = (name: string) => `https://${name.toLowerCase()}.example/front_${name.toLowerCase()}`;
/** What a model asks for in one step. */
const contact = (sites: string[], words = WORDS) => sites.map((name, n) => ({ id: `c${n}`, function: { name: `front_${name.toLowerCase()}`, arguments: JSON.stringify({ request: words }) } }));
const call = (...agents: string[]) => agents.map((name, n) => ({ id: `a${n}`, function: { name, arguments: '{"request":"Go."}' } }));

/**
 * The runtime with its own loop, a model that takes these steps, and somebody who gives these answers, one for each card.
 * `couriers` stand between the helper and each site, as at a coordinator's desk.
 */
const page = (sites: string[], steps: object[][], answers: string[], couriers = false) => {
  const engine: any = new Engine({ originUrl: "http://localhost:4101/" }), cards: string[] = [], reached: string[] = [];
  const agent = (name: string, tools: string[]) => ({ name, function: { description: "Helps." }, instructions: name, tools });
  engine.onConsent = async ({ peerLabel, requestText }: any) => { cards.push(`${peerLabel}: ${requestText}`); return answers.shift(); };
  engine.resolveRemote = async (url: string) => { reached.push(new URL(url).host.split(".")[0]!); return { invoke: async () => ({ result: "No.", slyData: {} }) }; };
  raiseLimits(engine);
  askTogether(engine, async wanted => { cards.push(wanted.map(({ peerLabel }) => peerLabel).join(" + ")); return answers.shift() as "allow"; });
  engine.top = {
    base: "http://localhost:4101/", manifest: {},
    network: new AgentNetwork({ link_labels: Object.fromEntries(sites.map(name => [front(name), name])), tools: couriers ? [agent("helper", sites.map(name => `courier_${name}`)), ...sites.map(name => agent(`courier_${name}`, [front(name)]))] : [agent("helper", sites.map(front))] }, "home"),
    llm: { baseUrl: "http://localhost:4101/api/llm/v1", chat: async ({ messages }: any) => {
      const [{ content: who }] = messages, name = who.trim().split("_")[1];
      if (!name) return { content: "Done.", toolCalls: steps.shift() ?? [] };
      // The second courier thinks longer than the first.
      await new Promise(done => { setTimeout(done, name === "Listed" ? 60 : 5); });
      return messages.at(-1).role === "tool" ? { content: "Answered.", toolCalls: [] } : { content: "", toolCalls: contact([name]) };
    } },
  };
  return { cards, reached, say: async () => { assert.equal((await engine.runTurn("Which of them fit?")).text, "Done."); return reached.splice(0).sort(); } };
};
const all = (sites: string[]) => sites.join(" + "), low = (sites: string[]) => sites.map(name => name.toLowerCase());

test("sites that are wanted in one step share one card, and one answer holds for all of them", async () => {
  const yes = page(SIX, [contact(SIX)], ["allow"]), no = page(SIX, [contact(SIX)], ["decline"]);
  assert.deepEqual([await yes.say(), yes.cards], [low(SIX), [all(SIX)]]);
  assert.deepEqual([await no.say(), no.cards], [[], [all(SIX)]]);
});

test("a yes lasts for the same sites and the same words until the assistant has answered, and no longer", async () => {
  const { cards, say } = page(HOMES, [contact(HOMES), contact(HOMES), contact(["Listed"]), contact(HOMES, "Where do you live?"), [], contact(HOMES)], ["allow", "decline", "decline"]);
  assert.deepEqual(await say(), ["asker", "asker", "listed", "listed", "listed"]);
  assert.deepEqual(cards, [all(HOMES), all(HOMES)], "one card for three rounds, and one for other words");
  assert.deepEqual(await say(), []);
  assert.equal(cards.length, 3, "the next message is asked about again");
});

test("a no is not asked about again in the same answer", async () => {
  const { cards, say } = page(HOMES, [contact(HOMES), contact(HOMES)], ["decline"]);
  assert.deepEqual([await say(), cards], [[], [all(HOMES)]]);
});

test("two agents that think for different times still share one card, in every round", async () => {
  const round = call("courier_Asker", "courier_Listed"), { cards, say } = page(HOMES, [round, round], ["allow"], true);
  assert.deepEqual([await say(), cards], [["asker", "asker", "listed", "listed"], [all(HOMES)]]);
});

test("a card names the sites in the order of the page, whichever agent was ready first", async () => {
  const turned = HOMES.toReversed(), { cards, say } = page(turned, [call("courier_Asker", "courier_Listed")], ["allow"], true);
  await say();
  assert.deepEqual(cards, [all(turned)]);
});

test("whoever wants to choose is asked about each site on a card of its own", async () => {
  const some = SIX.slice(0, 3), { cards, say } = page(some, [contact(some)], ["choose", "allow", "decline", "always"]);
  assert.deepEqual(await say(), ["aster", "cedar"]);
  assert.deepEqual(cards, [all(some), ...some.map(name => `${name}: ${WORDS}`)]);
});

test("one site alone is asked about every time, and one that is always allowed never again", async () => {
  const { cards, say } = page(SIX, [contact(["Aster"]), contact(["Aster"]), [], contact(SIX)], ["allow", "always", "allow"]);
  await say();
  assert.deepEqual(cards.splice(0), [`Aster: ${WORDS}`, `Aster: ${WORDS}`]);
  assert.deepEqual(await say(), low(SIX));
  assert.deepEqual(cards, [all(SIX.slice(1))]);
});

test("when the shared card cannot be shown, each site is asked about as before", async () => {
  const { cards, reached, say } = page(HOMES, [contact(HOMES)], []);
  assert.deepEqual([await say(), reached, cards], [[], [], [all(HOMES), ...HOMES.map(name => `${name}: ${WORDS}`)]], "an answer nobody gave opens no site");
});
