import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import papers from "../data/papers.json" with { type: "json" };
import review from "../../sites/reg-1/review.json" with { type: "json" };
import samples from "../../sites/samples.json" with { type: "json" };
import { REGISTRY_IDS, type RegistryId } from "../src/platform/directory.ts";
import { signPass } from "../src/platform/passes.ts";
import { startSites, type Answer, type Sites } from "./harness.ts";

let sites: Sites<"home-a" | RegistryId>;
before(async () => { sites = await startSites(["home-a", ...REGISTRY_IDS]); });
after(() => sites.stop());

const golden = JSON.parse(readFileSync(new URL("golden.json", import.meta.url), "utf8")), PUBLISHED = ["p1", "p2", "p3"] as const;
const problem = ({ status, body }: Answer) => [status, body?.type?.replace("/problems/", "")];
type Desk = ReturnType<typeof sites.visitor>;
const coordinator = async (id: RegistryId): Promise<Desk> => { const desk = sites.visitor(id); await desk.post("/seats"); return desk; };
/** A coordinator who came from the page of a family that has asked this registry. */
const askedBy = async (sample_id: "f1" | "f2", id: RegistryId): Promise<Desk> => {
  const family = sites.visitor("home-a"), desk = sites.visitor(id);
  await family.post("/seats");
  const { policy } = (await family.get("/registries")).body.registries.find((registry: any) => registry.id === id);
  assert.equal((await family.put(`/asks/${randomUUID()}`, { sample_id, signs: samples[sample_id].signs, registries: [{ id, policy_version: policy.version }] })).body.envelopes[0].state, "sealed");
  assert.equal((await desk.post("/seats", { pass: (await family.post("/passes", { to: id })).body.url.split("#pass=")[1] })).status, 200);
  return desk;
};
const pairPath = async (desk: Desk, child: string): Promise<string> => {
  const { pairs } = (await desk.get("/desk")).body, pair = pairs.find((one: any) => one.child_id === child);
  return `/desk/pairs/${pair.question_id}/${child}`;
};
const reviewer = async (): Promise<Desk> => {
  const desk = sites.visitor("reg-1"), ends = new Date(Date.now() + 21 * 86_400_000);
  const pass = signPass(sites.sites["reg-1"].site.keys, { id: randomUUID(), iss: "reg-1", aud: "reg-1", kind: "review", world: { id: randomUUID(), expires_at: ends.toISOString() }, exp: Math.floor(ends.getTime() / 1000) });
  assert.equal((await desk.post("/seats", { pass })).body.role, "reviewer");
  return desk;
};

test("a new desk shows the pairs the rule lets through, and for the other questions only how many there are", async () => {
  for (const [n, id] of REGISTRY_IDS.entries()) {
    const { status, body, text } = await (await coordinator(id)).get("/desk"), expected = PUBLISHED.map(sample => golden.samples[sample].today[n].candidate).filter(Boolean);
    assert.equal(status, 200);
    assert.deepEqual(body.pairs.map((pair: any) => pair.child_id), expected, id);
    assert.equal(body.sealed, 3 - expected.length);
    for (const sample of PUBLISHED) assert.ok(!text.includes(samples[sample].pmid), "the desk does not say which paper asks");
  }
});

test("when a family asks Dahlia, its desk is exactly what the contract shows", async () => {
  const { body } = await (await askedBy("f1", "reg-4")).get("/desk"), { question_id, received_at } = body.pairs[0];
  assert.match(question_id, /^[0-9a-f-]{36}$/);
  assert.ok(Math.abs(Date.parse(received_at) - Date.now()) < 10_000);
  assert.deepEqual(body, {
    registry: { id: "reg-4", name: "Dahlia" }, children: 59, reference_version: "hp-2026-12-09+panel-347+r1",
    rule: { true_pairs_flagged: [0.34, 0.37], wrong_per_question: 1.1, wrong_per_right: 22 }, sealed: 3,
    pairs: [{ question_id, child_id: "dahlia-059", source: "fictional", received_at, same: 6, close: 1, asked: 7, verdict: null, contact: null }],
    arrivals: [], review: null,
  });
});

test("the newest question comes first, and one whose time is over is gone", async () => {
  const desk = await askedBy("f1", "reg-4"), db = sites.db("reg-4"), path = await pairPath(desk, "dahlia-059"), id = path.split("/")[3];
  const copy = randomUUID();
  await db.query("INSERT INTO questions (id, world_id, home_id, source, signs, policy_version, body_hash, received_at, expires_at) SELECT $2, world_id, home_id, source, signs, policy_version, body_hash, now() + interval '1 second', expires_at FROM questions WHERE id = $1", [id, copy]);
  assert.deepEqual((await desk.get("/desk")).body.pairs.map((pair: any) => pair.question_id), [copy, id]);
  await db.query("UPDATE questions SET received_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = $1", [id]);
  assert.deepEqual((await desk.get("/desk")).body.pairs.map((pair: any) => pair.question_id), [copy]);
  assert.deepEqual(problem(await desk.get(path)), [404, "not-found"]);
  assert.deepEqual(problem(await desk.put(`${path}/verdict`, { verdict: "look_closer" })), [404, "not-found"]);
});

test("a pair is shown sign by sign, with names a parent and a doctor can read", async () => {
  const elm = await askedBy("f2", "reg-5");
  await elm.put("/desk/arrivals/elm-059", {});
  const desks = { f1: await askedBy("f1", "reg-4"), f2: elm, p1: await coordinator("reg-6"), p2: await coordinator("reg-3"), p3: await coordinator("reg-2") };
  for (const [sample, desk] of Object.entries(desks)) {
    const { child_id, same, close, asked, signs, only_listed } = golden.pairs[sample], path = await pairPath(desk, child_id), { status, body } = await desk.get(path);
    assert.equal(status, 200);
    assert.deepEqual(body.signs.map((row: any) => ({ ...row, asked: row.asked.id, listed: row.listed.id, common: row.common?.id ?? null })), signs, sample);
    assert.deepEqual(body.only_listed.map((sign: any) => sign.id), only_listed);
    for (const sign of [...body.only_listed, ...body.signs.flatMap((row: any) => [row.asked, row.listed, ...(row.common ? [row.common] : [])])]) {
      assert.deepEqual(Object.keys(sign), ["id", "name", "plain"]);
      assert.ok(sign.name.length > 2);
    }
    assert.equal(body.seen_out_of, 350);
    assert.deepEqual([body.verdict, body.papers, body.contact], [null, null, null]);
    const shown = (await desk.get("/desk")).body.pairs.find((pair: any) => pair.child_id === child_id);
    assert.deepEqual([shown.same, shown.close, shown.asked], [same, close, asked]);
    assert.deepEqual([path, body.question.source, body.question.received_at], [`/desk/pairs/${body.question_id}/${body.child_id}`, shown.source, shown.received_at]);
  }
  const { body } = await desks.f1.get(await pairPath(desks.f1, "dahlia-059"));
  assert.deepEqual(body.signs[0].asked, { id: "HP:0000966", name: "Hypohidrosis", plain: "Decreased ability to sweat" });
  assert.deepEqual(body.child, { source: "fictional", label: "Made-up child, six years old" });
});

test("papers and diagnoses are shown after the decision, and never before (T10)", async () => {
  for (const [sample, registry, same] of [["p1", "reg-6", true], ["p2", "reg-3", true], ["p3", "reg-2", false]] as const) {
    const desk = await coordinator(registry), path = await pairPath(desk, golden.pairs[sample].child_id), { pmid } = samples[sample];
    const { rows: [child] } = await sites.db(registry).query("SELECT pmid, paper_title AS title, published_diagnosis AS diagnosis FROM children WHERE id = $1", [golden.pairs[sample].child_id]);
    const question = { pmid, ...papers[pmid as keyof typeof papers] }, before = (await desk.get(path)).text + (await desk.get("/desk")).text;
    for (const secret of [...Object.values(question), ...Object.values(child)] as string[]) assert.ok(!before.includes(secret), secret);
    const { status, body } = await desk.put(`${path}/verdict`, { verdict: "not_related" });
    assert.equal(status, 200);
    assert.deepEqual(body.papers, { question, child, same_diagnosis: same }, sample);
    assert.deepEqual((await desk.get(path)).body, body);
  }
  const desk = await askedBy("f1", "reg-4"), { body } = await desk.put(`${await pairPath(desk, "dahlia-059")}/verdict`, { verdict: "look_closer" });
  assert.deepEqual(body.papers, { question: null, child: null, same_diagnosis: null }, "a made-up child has no paper");
});

test("two papers are about the same disease when its code is the same, whatever name each uses", async () => {
  const desk = await coordinator("reg-6"), path = await pairPath(desk, golden.pairs.p1.child_id), db = sites.db("reg-6"), rename = (name: string) => db.query("UPDATE children SET published_diagnosis = $2 WHERE id = $1", [golden.pairs.p1.child_id, name]);
  await rename("OMIM:616914 MFLS");
  assert.equal((await desk.put(`${path}/verdict`, { verdict: "look_closer" })).body.papers.same_diagnosis, true);
  await rename("OMIM:616914 Marfan lipodystrophy syndrome");
});

test("a verdict can be repeated and changed, until there is a contact", async () => {
  const desk = await askedBy("f1", "reg-4"), path = await pairPath(desk, "dahlia-059"), decide = (body: object) => desk.put(`${path}/verdict`, body);
  const first = (await decide({ verdict: "cannot_tell", comment: "Too few signs" })).body;
  assert.deepEqual({ ...first.verdict, decided_at: null }, { verdict: "cannot_tell", comment: "Too few signs", decided_at: null });
  assert.deepEqual((await decide({ verdict: "cannot_tell", comment: "Too few signs" })).body, first, "saying the same again changes nothing, not even the time");
  const { status, body } = await decide({ verdict: "look_closer" });
  assert.equal(status, 200);
  assert.deepEqual([body.verdict.verdict, body.verdict.comment], ["look_closer", null]);
  assert.deepEqual((await desk.get("/desk")).body.pairs[0].verdict, body.verdict);
  await sites.db("reg-4").query("INSERT INTO contacts (id, question_id, child_id, asker_door_id, listed_door_id) VALUES (gen_random_uuid(), $1, 'dahlia-059', gen_random_uuid(), gen_random_uuid())", [body.question_id]);
  for (const other of [{ verdict: "not_related" }, { verdict: "look_closer", comment: "Changed my mind" }]) assert.deepEqual(problem(await decide(other)), [409, "contact-exists"]);
  const again = await decide({ verdict: "look_closer" });
  assert.equal(again.status, 200);
  assert.deepEqual(Object.keys(again.body.contact).sort(), ["close_reason", "id", "state"], "no secret of a door is ever here");
  assert.deepEqual((await desk.get("/desk")).body.pairs[0].contact, again.body.contact);
});

test("two verdicts at the same moment never end in an error of ours", async () => {
  const desk = await askedBy("f1", "reg-4"), path = await pairPath(desk, "dahlia-059");
  const answers = await Promise.all(["look_closer", "not_related", "cannot_tell", "look_closer"].map(verdict => desk.put(`${path}/verdict`, { verdict })));
  assert.deepEqual(answers.map(({ status }) => status), [200, 200, 200, 200]);
});

test("a verdict that is changed while a contact is being opened waits for it, and is then refused", async () => {
  const desk = await askedBy("f1", "reg-4"), path = await pairPath(desk, "dahlia-059"), opening = await sites.db("reg-4").connect();
  await desk.put(`${path}/verdict`, { verdict: "look_closer" });
  await opening.query("BEGIN");
  await opening.query("INSERT INTO contacts (id, question_id, child_id, asker_door_id, listed_door_id) VALUES (gen_random_uuid(), $1, 'dahlia-059', gen_random_uuid(), gen_random_uuid())", [path.split("/")[3]]);
  const changing = desk.put(`${path}/verdict`, { verdict: "not_related" });
  await new Promise(done => setTimeout(done, 100));
  await opening.query("COMMIT");
  opening.release();
  assert.deepEqual(problem(await changing), [409, "contact-exists"]);
});

test("the shape of a verdict is checked", async () => {
  const desk = await askedBy("f1", "reg-4"), path = await pairPath(desk, "dahlia-059");
  for (const body of [{}, { verdict: "yes" }, { verdict: "look_closer", comment: "" }, { verdict: "look_closer", comment: "  " }, { verdict: "look_closer", comment: "x".repeat(501) }, { verdict: "look_closer", comment: "a\u0000b" }, { verdict: "look_closer", note: "x" }])
    assert.deepEqual(problem(await desk.put(`${path}/verdict`, body)), [400, "invalid-request"], JSON.stringify(body).slice(0, 60));
  assert.equal((await desk.put(`${path}/verdict`, { verdict: "look_closer", comment: "é".repeat(500) })).status, 200);
});

test("nobody opens a pair the rule did not let through, or one of another visitor (T6, T9)", async () => {
  const [desk, other] = [await askedBy("f1", "reg-4"), await askedBy("f1", "reg-4")], path = await pairPath(desk, "dahlia-059"), id = path.split("/")[3]!;
  const sealed = (await sites.db("reg-4").query("SELECT id FROM questions WHERE pmid IS NOT NULL AND world_id = (SELECT world_id FROM questions WHERE id = $1)", [id])).rows;
  assert.equal(sealed.length, 3);
  const closed = [`/desk/pairs/${id}/dahlia-001`, `/desk/pairs/${id}/aster-001`, `/desk/pairs/${randomUUID()}/dahlia-059`, ...sealed.map(row => `/desk/pairs/${row.id}/dahlia-059`)];
  for (const [who, paths] of [[desk, closed], [other, [path]]] as const) for (const one of paths) {
    assert.deepEqual(problem(await who.get(one)), [404, "not-found"], one);
    assert.deepEqual(problem(await who.put(`${one}/verdict`, { verdict: "look_closer" })), [404, "not-found"], one);
  }
  assert.deepEqual(problem(await sites.send("reg-4", "GET", "/desk")), [401, "no-seat"]);
  assert.deepEqual(problem(await sites.send("reg-4", "GET", path)), [401, "no-seat"]);
  for (const one of [`${path}/verdict`, "/desk/arrivals/dahlia-059"]) assert.deepEqual(problem(await desk.call("PUT", one, { verdict: "look_closer" }, { Origin: "https://elsewhere.test" })), [403, "origin-not-allowed"]);
});

test("a pair that was decided stays on the desk, also when the rule would no longer show it", async () => {
  const desk = await coordinator("reg-4"), db = sites.db("reg-4");
  assert.equal((await desk.get("/desk")).body.sealed, 3);
  const { rows: [{ id }] } = await db.query("SELECT id FROM questions WHERE pmid = $1 AND world_id = (SELECT world_id FROM seats ORDER BY created_at DESC LIMIT 1)", [samples.p1.pmid]);
  await db.query("INSERT INTO verdicts (question_id, child_id, verdict) VALUES ($1, 'dahlia-007', 'cannot_tell')", [id]);
  const { body } = await desk.get("/desk");
  assert.deepEqual([body.sealed, body.pairs.map((pair: any) => pair.child_id)], [2, ["dahlia-007"]]);
  assert.equal((await desk.get(`/desk/pairs/${id}/dahlia-007`)).body.verdict.verdict, "cannot_tell");
  assert.equal((await desk.put(`/desk/pairs/${id}/dahlia-007/verdict`, { verdict: "not_related" })).status, 200);
});

test("a child that joins later wakes up a question that was waiting, for this visitor only", async () => {
  const [desk, other] = [await askedBy("f2", "reg-5"), await askedBy("f2", "reg-5")];
  const before = (await desk.get("/desk")).body;
  assert.deepEqual([before.children, before.sealed, before.pairs, before.arrivals], [58, 4, [], [{ child_id: "elm-059", label: "Made-up child, eight years old", arrived_at: null }]]);
  const { status, body } = await desk.put("/desk/arrivals/elm-059", {});
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body), ["child_id", "arrived_at"]);
  assert.deepEqual((await desk.put("/desk/arrivals/elm-059", {})).body, body);
  const now = (await desk.get("/desk")).body;
  assert.deepEqual([now.children, now.sealed, now.pairs.map((pair: any) => pair.child_id), now.arrivals[0].arrived_at], [59, 3, ["elm-059"], body.arrived_at]);
  assert.deepEqual((await other.get("/desk")).body.pairs, []);
  for (const [who, child] of [[desk, "elm-001"], [desk, "elm-999"], [await coordinator("reg-4"), "dahlia-059"]] as const) assert.deepEqual(problem(await who.put(`/desk/arrivals/${child}`, {})), [404, "not-found"], child);
});

test("a reviewer judges twenty pairs without learning anything until the last one is done", async () => {
  const desk = await reviewer(), { body } = await desk.get("/desk"), paths = body.pairs.map((pair: any) => `/desk/pairs/${pair.question_id}/${pair.child_id}`) as string[];
  assert.deepEqual([paths.length, body.sealed, body.review], [20, 0, { decided: 0, total: 20 }]);
  assert.deepEqual(paths, [...paths].sort(), "in an order that says nothing");
  for (const [n, path] of paths.entries()) {
    const { status, body } = await desk.put(`${path}/verdict`, { verdict: n % 2 ? "look_closer" : "not_related" });
    assert.equal(status, 200);
    assert.equal(body.papers === null, n < 19, String(n));
    if (n === 0) {
      assert.equal((await desk.put(`${path}/verdict`, { verdict: "not_related" })).status, 200);
      for (const other of [{ verdict: "look_closer" }, { verdict: "not_related", comment: "Looked again" }]) assert.deepEqual(problem(await desk.put(`${path}/verdict`, other)), [409, "already-decided"]);
      assert.deepEqual((await desk.get("/desk")).body.review, { decided: 1, total: 20 });
      assert.equal((await desk.get(path)).body.papers, null);
    }
  }
  const same = [];
  for (const path of paths) {
    const { papers: { question, same_diagnosis } } = (await desk.get(path)).body, expected = review.find(({ pmid }) => pmid === question.pmid)!;
    assert.equal(path.split("/")[4], expected.child_id);
    assert.equal(same_diagnosis, expected.same_diagnosis);
    same.push(same_diagnosis);
  }
  assert.equal(same.filter(Boolean).length, 10);
});

test("a reviewer can do nothing else here", async () => {
  const desk = await reviewer();
  assert.deepEqual(problem(await desk.post("/passes", { to: "home-b" })), [404, "not-found"]);
  assert.deepEqual(problem(await desk.put("/desk/arrivals/aster-001", {})), [404, "not-found"]);
});
