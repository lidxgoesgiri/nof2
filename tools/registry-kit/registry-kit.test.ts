import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { cp, mkdtemp, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { DIRECTORY, REGISTRY_IDS } from "../../backend/src/platform/directory.ts";
import { newRegistry, policiesFile, textOf } from "./registry-kit.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url)), EXAMPLE = readFileSync(new URL("example.csv", import.meta.url), "utf8");
/** The demo as it is published, whatever somebody has added to this copy of it. */
const only = <T extends object>(part: T) => Object.fromEntries(Object.entries(part).filter(([id]) => !/^reg-[7-9]$/.test(id))) as T;
const EIGHT = { ...DIRECTORY, sites: only(DIRECTORY.sites), local: only(DIRECTORY.local), production: only(DIRECTORY.production) };
const make = (name: string, list: string, directory = EIGHT) => newRegistry(name, list, directory);
const listOf = ({ files }: ReturnType<typeof newRegistry>) => JSON.parse(files["sites/reg-7/children.json"]!);
/** What the kit says about a list that it does not accept. */
const refusal = (list: string, name = "Ginkgo"): string => { try { make(name, list); } catch (error) { return (error as Error).message; } return "accepted"; };
const PAPER = `11506412,"A title, with ""quotes""",OMIM:620727 Ullrich congenital muscular dystrophy 1B`;

test("a sign may be a code, the official name or an everyday name", () => {
  const [child] = listOf(make("Ginkgo", `pmid,title,diagnosis,signs\n${PAPER},HP:0002650; low MUSCLE tone ;Ptosis;Eye drop\n`));
  assert.deepEqual({ ...child, reference_bar: null }, {
    id: "ginkgo-001", source: "published", label: "Child 1", signs: ["HP:0002650", "HP:0001252", "HP:0000508"], pmid: "11506412", paper_title: `A title, with "quotes"`, published_diagnosis: "OMIM:620727 Ullrich congenital muscular dystrophy 1B",
    home_id: null, home_sample_id: null, arrives_later: false, reference_bar: null, reference_version: "hp-2026-12-09+panel-347+r1",
  });
});

test("a published child gets the same bar here as on the list it is already on", () => {
  const known = (JSON.parse(readFileSync(path.join(ROOT, "sites/reg-6/children.json"), "utf8")) as { pmid: string; paper_title: string; published_diagnosis: string; signs: string[]; reference_bar: number }[]).slice(0, 5);
  const cell = (text: string) => `"${text.replaceAll('"', '""')}"`;
  const again = listOf(make("Ginkgo", `signs;notes;diagnosis;title;pmid\r\n${known.map(child => [child.signs.join("\n"), "never copied", child.published_diagnosis, child.paper_title, child.pmid].map(cell).join(";")).join("\r\n")}`));
  assert.deepEqual(again.map((child: (typeof known)[number]) => [child.pmid, child.paper_title, child.signs, child.reference_bar]), known.map(child => [child.pmid, child.paper_title, child.signs, child.reference_bar]));
  assert.ok(!JSON.stringify(again).includes("never copied"));
});

test("a list with mistakes is refused as a whole, and every mistake is named with its row", () => {
  const list = [
    "PMID,Title,Diagnosis,Signs",
    `${PAPER},Scoliosis; droopy eyes; Ptosis`,
    "",
    `not a number,,Ullrich disease,Scoliosis; Ptosis; Ataxia`,
    `${PAPER},Ptosis; HP:0000508; Eye drop; HP:9999999`,
    `${PAPER},Ptosis; Ataxia; Scoliosis; Severe; Autosomal recessive inheritance`,
  ].join("\r\n");
  assert.equal(refusal(list), `Nothing was written, because of this list:
Row 2: no sign is called "droopy eyes". Near it: Cat eye (HP:0000612), Red eye (HP:0025337), Drooping upper eyelid (HP:0000508), Pink eye (HP:0000509), Lazy eye (HP:0000646)
Row 4: "not a number" is not a PubMed number. Only children from published papers belong on a sample registry
Row 4: the title of the paper is missing
Row 4: the diagnosis has to begin with its OMIM number, such as "OMIM:620727 Ullrich congenital muscular dystrophy 1B", because the desk compares by that number
Row 5: no sign is called "HP:9999999"
Row 5: a child needs at least 3 different signs
Row 6: "Severe" is not a sign of the body
Row 6: "Autosomal recessive inheritance" is not a sign of the body`);
  assert.equal(refusal(`pmid,signs\n1,Ptosis`), "The first row has to name the columns pmid, title, diagnosis and signs. Missing: title, diagnosis");
  assert.equal(refusal(`pmid,title,diagnosis,signs\n`), "There is no child on this list");
  assert.equal(refusal(`pmid,title,diagnosis,signs\n1,"A title,x,Ptosis; Ataxia; Scoliosis\n`), "Row 2: a quotation mark is missing or in the wrong place");
});

test("a text that a comma has cut in two is refused, and empty cells at the end of a row are not", () => {
  const head = "pmid,title,diagnosis,signs\n", signs = "Scoliosis; Ptosis; Ataxia";
  assert.equal(refusal(`${head}11506412,A title, with a comma,OMIM:620727 Ullrich disease,${signs}\n${PAPER},${signs}; Weakness, muscular; Tremor\n`), `Nothing was written, because of this list:
Row 2: this row has more cells than the first row. A text with "," in it needs quotation marks around it
Row 3: this row has more cells than the first row. A text with "," in it needs quotation marks around it`);
  assert.equal(refusal(`${head}${PAPER},${signs},,\n`), "accepted");
});

test("two children with exactly the same signs are refused, because each would hide the other at the desk", () => {
  assert.equal(refusal(`pmid,title,diagnosis,signs\n${PAPER},Scoliosis; Ptosis; Ataxia\n${PAPER},Scoliosis; Ptosis; Ataxia; Tremor\n30847374,Another title,OMIM:620542 Neuronopathy,Spastic ataxia; HP:0002650; Drooping upper eyelid\n`), `Nothing was written, because of this list:
Row 4: these are exactly the signs of row 2. The desk shows the closest child, and of two such children neither is the closest`);
});

test("a list that is not saved as UTF-8 is refused, because its letters would be lost", () => {
  const list = "pmid,title,diagnosis,signs\n1,Le syndrome de l'épileptique,OMIM:620542 Épilepsie,Ptosis; Ataxia; Scoliosis\n";
  assert.equal(textOf(Buffer.from(`\uFEFF${list}`)), list);
  for (const kind of ["latin1", "utf16le"] as const) assert.throws(() => textOf(Buffer.from(`\uFEFF${list}`.slice(kind === "latin1" ? 1 : 0), kind)), { message: `This list is not saved as UTF-8, so letters such as é would be lost. Save it again as "CSV UTF-8"` });
});

test("a name is one new word, because the registry's agent is called after it", () => {
  for (const name of ["", "ginkgo", "Ginkgo Tree", "Gi", "Ginkgo2", "Ginkgo/../x"]) assert.equal(refusal(EXAMPLE, name), `"${name}" can not be the name of a registry. It has to be one word such as Ginkgo, with 3 to 20 letters`);
  assert.equal(refusal(EXAMPLE, "Fern"), "There already is a registry called Fern");
});

test("a sign too fine for the reference data becomes the nearest wider one, and the kit says so", () => {
  const made = make("Ginkgo", `pmid,title,diagnosis,signs\n${PAPER},Spastic ataxia; Late-onset distal muscle weakness; Ptosis`);
  assert.deepEqual(listOf(made)[0].signs, ["HP:0001251", "HP:0002460", "HP:0000508"]);
  assert.deepEqual(made.notes, [
    `Row 2: "Spastic ataxia" is finer than the reference data. The list has the wider sign "Ataxia"`,
    `Row 2: "Late-onset distal muscle weakness" is finer than the reference data. The list has the wider sign "Weakness of outermost muscles"`,
  ]);
  assert.deepEqual(make("Ginkgo", EXAMPLE).notes, []);
});

test("the new registry gets an address, a key and rules of its own, and nothing changes for the others", () => {
  const { id, files } = make("Ginkgo", EXAMPLE), without = (text: string) => text.replaceAll(" https://nof2-ginkgo.vercel.app", ""), directory = JSON.parse(files["sites/directory.json"]!), rules = JSON.parse(files["sites/reg-7/policy.json"]!);
  assert.equal(id, "reg-7");
  assert.deepEqual(Object.keys(files).sort(), ["sites/directory.json", "sites/policies.js", "sites/reg-7/children.json", "sites/reg-7/policy.json", "vercel.json"]);
  assert.deepEqual([directory.sites[id], directory.local[id].origin, directory.production[id]], [{ kind: "registry", slug: "ginkgo", name: "Ginkgo" }, "http://localhost:4109", { origin: "https://nof2-ginkgo.vercel.app", public_key: "" }]);
  assert.deepEqual(rules.sections.map((part: { id: string }) => part.id), ["G1", "G2", "G3", "G4", "G5", "G6"]);
  for (const part of ["sites", "local", "production"]) delete directory[part][id];
  assert.deepEqual(directory, EIGHT);
  assert.equal(without(files["vercel.json"]!), without(readFileSync(path.join(ROOT, "vercel.json"), "utf8")));
  assert.match(files["vercel.json"]!, /connect-src [^;]* https:\/\/nof2-ginkgo\.vercel\.app [^;]*; frame-src [^;]* https:\/\/nof2-ginkgo\.vercel\.app;/);
});

test("the server reads the rules of every registry in the directory", () => {
  assert.equal(readFileSync(path.join(ROOT, "sites/policies.js"), "utf8"), policiesFile(REGISTRY_IDS));
});

test("there is room for nine registries", () => {
  const add = (name: string, directory?: typeof DIRECTORY) => make(name, EXAMPLE, directory), after = ({ files }: ReturnType<typeof newRegistry>) => JSON.parse(files["sites/directory.json"]!) as typeof DIRECTORY;
  const nine = add("Iris", after(add("Hazel", after(add("Ginkgo")))));
  assert.equal(nine.id, "reg-9");
  assert.throws(() => add("Juniper", after(nine)), /^Error: There is no room for Juniper: this demo holds nine registries$/);
});

test("in a copy of this project one command adds a registry that a family can ask and a coordinator can read", async t => {
  const copy = await mkdtemp(path.join(tmpdir(), "nof2-kit-")), packages = path.join(copy, "backend/node_modules");
  // The link goes first: whatever deletes the copy must not follow it into the real packages.
  t.after(async () => { await unlink(packages); await rm(copy, { recursive: true, force: true }); });
  await Promise.all(["agents/page", "backend/data", "backend/migrations", "backend/scripts", "backend/src", "backend/tests", "backend/third_party", "sites", "tools/registry-kit", "package.json", "vercel.json"].map(part => cp(path.join(ROOT, part), path.join(copy, part), { recursive: true })));
  await symlink(path.join(ROOT, "backend/node_modules"), packages, "junction");
  await writeFile(path.join(copy, "sites/directory.json"), JSON.stringify(EIGHT));
  const { stdout } = await promisify(execFile)(process.execPath, ["tools/registry-kit/registry-kit.ts", "Ginkgo", "tools/registry-kit/example.csv"], { cwd: copy });
  assert.match(stdout, /Ginkgo is reg-7, with 8 children\./);

  const from = <T>(file: string): Promise<T> => import(pathToFileURL(path.join(copy, file)).href), id = "reg-7" as "reg-6";
  const { startSites } = await from<typeof import("../../backend/tests/harness.ts")>("backend/tests/harness.ts"), { askedBy } = await from<typeof import("../../backend/tests/story.ts")>("backend/tests/story.ts");
  const sites = await startSites(["home-a", id]);
  t.after(() => sites.stop());
  const { family, desk, question_id } = await askedBy(sites, "p2", id), { policy, ...ginkgo } = (await family.get("/registries")).body.registries[6];
  assert.deepEqual(ginkgo, { id, name: "Ginkgo", origin: "http://localhost:4109", agent: "http://localhost:4109/ginkgo_front", demo: true, reachable: true });
  assert.equal(policy.min_signs, 5);
  const { registry, children, pairs } = (await desk.get("/desk")).body;
  assert.deepEqual([registry, children, pairs.map((pair: { question_id: string; child_id: string }) => [pair.question_id, pair.child_id])], [{ id, name: "Ginkgo" }, 8, [[question_id, "ginkgo-002"]]]);
});
