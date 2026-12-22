import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import samples from "../../sites/samples.json" with { type: "json" };
import type { RegistryId } from "../src/platform/directory.ts";
import type { Sites } from "./harness.ts";

/** A family at home A asks one registry through its own page, and a coordinator arrives there from that page. */
export const askedBy = async (sites: Sites<any>, sample_id: "f1" | "f2" | "p1" | "p2", to: RegistryId) => {
  const family = sites.visitor("home-a"), desk = sites.visitor(to), ask = randomUUID();
  await family.post("/seats");
  const { policy } = (await family.get("/registries")).body.registries.find(({ id }: { id: string }) => id === to);
  assert.equal((await family.put(`/asks/${ask}`, { sample_id, signs: samples[sample_id].signs, registries: [{ id: to, policy_version: policy.version }] })).body.envelopes[0].state, "sealed");
  assert.equal((await desk.post("/seats", { pass: (await family.post("/passes", { to })).body.url.split("#pass=")[1] })).status, 200);
  const { rows: [sent] } = await sites.db("home-a").query<{ question_id: string; world_id: string; expires_at: Date }>(
    "SELECT e.question_id, a.world_id, w.expires_at FROM envelopes e JOIN asks a ON a.id = e.ask_id JOIN worlds w ON w.id = a.world_id WHERE a.id = $1", [ask]);
  return { family, desk, ask, question_id: sent!.question_id, world: { id: sent!.world_id, expires_at: sent!.expires_at.toISOString() } };
};

export type HomeId = "home-a" | "home-b";
export const HOMES = ["home-a", "home-b"] as const;
/** What the two families of each story settle on, and the first package their registry proposes. */
export const STORIES = {
  f1: {
    registry: "reg-4", child_id: "dahlia-059",
    first: { language: "en", channel: "letters", companion: "coordinator_present", first_share: "first_names", photos: "after_first_contact", pace: "within_a_month" },
    settled: { language: "interpreter", channel: "letters", companion: "coordinator_present", first_share: "shared_signs", photos: "never", pace: "within_a_month" },
  },
  f2: {
    registry: "reg-5", child_id: "elm-059",
    first: { language: "id", channel: "voice", companion: "coordinator_present", first_share: "shared_signs", photos: "never", pace: "no_deadline" },
    settled: { language: "fr", channel: "letters", companion: "coordinator_on_call", first_share: "shared_signs", photos: "never", pace: "no_deadline" },
  },
} as const;

/** A pair whose coordinator wants a closer look, and everything that coordinator can do with a contact for it. */
export const matched = async (sites: Sites<any>, sample: keyof typeof STORIES = "f1") => {
  const { registry, child_id } = STORIES[sample], story = await askedBy(sites, sample, registry), { desk, question_id } = story, id = randomUUID(), path = `/desk/contacts/${id}`;
  if (sample === "f2") await desk.put("/desk/arrivals/elm-059", {});
  assert.equal((await desk.put(`/desk/pairs/${question_id}/${child_id}/verdict`, { verdict: "look_closer" })).status, 200);
  let doors: string[] = [];
  return {
    ...story, registry, child_id, id, path,
    make: async () => {
      const answer = await desk.put(path, { question_id, child_id });
      const { rows: [contact] } = await sites.db(registry).query<{ asker_door_id: string; listed_door_id: string }>("SELECT asker_door_id, listed_door_id FROM contacts WHERE id = $1", [id]);
      if (contact) doors = [contact.asker_door_id, contact.listed_door_id];
      return answer;
    },
    get: () => desk.get(path),
    ask: (terms: object) => desk.post(`${path}/ask-homes`, { terms }),
    send: (terms: object = STORIES[sample].settled) => desk.post(`${path}/send`, { terms }),
    close: (reason = "coordinator") => desk.post(`${path}/close`, { reason }),
    takeBack: () => story.family.post(`/asks/${story.ask}/take-back`),
    doors: () => doors,
    /** The contact as the registry has it, or nothing when it is gone. */
    kept: async () => (await sites.db(registry).query<{ state: string; close_reason: string | null; busy_until: Date | null }>("SELECT state, close_reason, busy_until FROM contacts WHERE id = $1", [id])).rows[0],
    /** The two doors as the two homes have them: the asking family's first. */
    atHomes: () => Promise.all(HOMES.map(async (home, n) => (await sites.db(home).query<{ state: string }>("SELECT state FROM doors WHERE world_id = $1 AND side = $2", [story.world.id, ["asker", "listed"][n]])).rows[0]?.state)),
    /** How many letters the two homes keep behind these doors, whether or not a family can read them. */
    letters: () => Promise.all(HOMES.map(async home => (await sites.db(home).query("SELECT 1 FROM letters l JOIN doors d ON d.id = l.door_id WHERE d.world_id = $1", [story.world.id])).rowCount)),
  };
};
export type Matched = Awaited<ReturnType<typeof matched>>;

/** Waits for something that happens behind an answer. */
export const until = async (what: string, isSo: () => boolean | Promise<boolean>) => {
  for (let n = 0; n < 300; n++) { if (await isSo()) return; await new Promise(done => setTimeout(done, 10)); }
  assert.fail(`waited three seconds for this: ${what}`);
};
/** Doors are closed behind the answer that made it necessary. This waits until a registry has none left to close. */
export const allClosed = (sites: Sites<any>, registry: RegistryId) => until(`${registry} has no more doors to close`, async () => !(await sites.db(registry).query("SELECT 1 FROM door_closings")).rowCount);
