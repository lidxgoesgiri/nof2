// Turns a list of published children into one more sample registry: npm run registry -- Ginkgo my-list.csv
// How to write the list is in README.md beside this file.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { searchIn } from "../../agents/page/search.js";
import vocabulary from "../../agents/page/vocabulary.json" with { type: "json" };
import { keep } from "../../backend/scripts/lib/keep.ts";
import { lines, publishedChild, readReference } from "../../backend/scripts/lib/reference.ts";
import { DIRECTORY, type RegistryId, type SiteId } from "../../backend/src/platform/directory.ts";
import { LOCAL_SITE_KEY, siteKeys } from "../../backend/src/platform/keys.ts";
import rules from "../../sites/reg-6/policy.json" with { type: "json" };

const COLUMNS = ["pmid", "title", "diagnosis", "signs"] as const;

/** sites/policies.js: one file through which the server reads the rules of every registry. */
export const policiesFile = (ids: readonly string[]) => `// The rules of every registry in directory.json. tools/registry-kit writes this file.
${ids.map((id, n) => `import rules${n + 1} from "./${id}/policy.json" with { type: "json" };`).join("\n")}

export default { ${ids.map((id, n) => `"${id}": rules${n + 1}`).join(", ")} };
`;

/** The text of a list. Another way of saving it would turn its letters into question marks, and nobody would see that before the desk does. */
export const textOf = (bytes: Uint8Array): string => {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw new Error(`This list is not saved as UTF-8, so letters such as é would be lost. Save it again as "CSV UTF-8"`); }
};

/** The cells of a file as spreadsheets save it: with commas, semicolons or tabs between them, and quotes around some. */
const cellsOf = (text: string): string[][] => {
  const between = /[,;\t]/.exec(text)?.[0] ?? ",", rows: string[][] = [[]];
  for (const [, cell = "", end] of text.matchAll(new RegExp(`("(?:[^"]|"")*"|[^"${between}\\r\\n]*)(${between}|\\r?\\n|$)`, "gy"))) {
    rows.at(-1)!.push((cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell).trim());
    if (end === "") return rows;
    if (end !== between) rows.push([]);
  }
  throw new Error(`Row ${rows.length}: a quotation mark is missing or in the wrong place`);
};

/** Works out every file of the new registry, without writing any. A list with mistakes is refused as a whole. */
export const newRegistry = (name: string, list: string, directory = DIRECTORY) => {
  if (!/^[A-Z][a-z]{2,19}$/.test(name)) throw new Error(`"${name}" can not be the name of a registry. It has to be one word such as Ginkgo, with 3 to 20 letters`);
  const slug = name.toLowerCase(), [first = [], ...rows] = cellsOf(list), header = first.map(column => column.toLowerCase()), missing = COLUMNS.filter(column => !header.includes(column));
  if (Object.values(directory.sites).some(site => site.slug === slug)) throw new Error(`There already is a registry called ${name}`);
  const others = (Object.keys(directory.sites) as SiteId[]).filter((id): id is RegistryId => directory.sites[id].kind === "registry"), number = others.length + 1, id = `reg-${number}`;
  if (number > 9) throw new Error(`There is no room for ${name}: this demo holds nine registries`);
  if (missing.length) throw new Error(`The first row has to name the columns pmid, title, diagnosis and signs. Missing: ${missing.join(", ")}`);

  const { ontology: { entries, renamed }, diseases, words, version, bar, isSign } = readReference(), near = searchIn(vocabulary);
  const called = new Map([...entries].flatMap(([id, { name, lay }]) => [name, ...lay].map(word => [word.toLowerCase(), id])));
  const wider = (id: string): string => { for (let level = [id]; ; level = level.flatMap(at => entries.get(at)!.parents)) { const found = level.find(at => words.has(at)); if (found) return found; } };
  const wrong: string[] = [], notes: string[] = [], children: ReturnType<typeof publishedChild>[] = [], rowOf = new Map<string, number>();
  rows.forEach((cells, i) => {
    if (cells.every(cell => !cell)) return;
    const [pmid, title, diagnosis, signs] = COLUMNS.map(column => cells[header.indexOf(column)] ?? "") as [string, string, string, string], no = (what: string) => { wrong.push(`Row ${i + 2}: ${what}`); };
    if (cells.slice(header.length).some(Boolean)) return no(`this row has more cells than the first row. A text with "," in it needs quotation marks around it`);
    if (!/^\d{1,8}$/.test(pmid)) no(`"${pmid}" is not a PubMed number. Only children from published papers belong on a sample registry`);
    if (!title) no("the title of the paper is missing");
    if (!/^OMIM:\d{6} \S/.test(diagnosis)) no(`the diagnosis has to begin with its OMIM number, such as "OMIM:620727 Ullrich congenital muscular dystrophy 1B", because the desk compares by that number`);
    const ids = new Set<string>(), unknown = new Set<string>();
    for (const sign of signs.split(/[;|\n]/).map(part => part.trim()).filter(Boolean)) {
      const id = entries.has(sign) ? sign : renamed.get(sign) ?? called.get(sign.toLowerCase());
      if (!id) {
        const others = near(sign).map(({ id, name, plain }) => `${plain ?? name} (${id})`);
        unknown.add(sign);
        no(`no sign is called "${sign}"${others.length ? `. Near it: ${others.join(", ")}` : ""}`);
        continue;
      }
      const kept = wider(id), { name, plain } = words.sign(kept);
      ids.add(kept);
      if (!isSign(kept)) { no(`"${sign}" is not a sign of the body`); continue; }
      if (kept !== id) notes.push(`Row ${i + 2}: "${sign}" is finer than the reference data. The list has the wider sign "${plain ?? name}"`);
    }
    if (ids.size + unknown.size < 3) no("a child needs at least 3 different signs");
    else if (!unknown.size) {
      const all = [...ids].sort().join(), twin = rowOf.get(all);
      if (twin) no(`these are exactly the signs of row ${twin}. The desk shows the closest child, and of two such children neither is the closest`);
      else rowOf.set(all, i + 2);
    }
    if (wrong.length) return;
    const own = diseases.findIndex(([paper]) => diagnosis.startsWith(`${paper!.dx} `));
    children.push(publishedChild(slug, children.length + 1, { pmid, title, diagnosis }, [...ids], bar([...ids], own), version));
  });
  if (wrong.length) throw new Error(`Nothing was written, because of this list:\n${wrong.join("\n")}`);
  if (!children.length) throw new Error("There is no child on this list");

  const origin = `https://nof2-${slug}.vercel.app`, vercel = readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"), grown = structuredClone(directory);
  Object.assign(grown.sites, { [id]: { kind: "registry", slug, name } });
  Object.assign(grown.local, { [id]: { origin: `http://localhost:${4102 + number}`, public_key: siteKeys(LOCAL_SITE_KEY(id)).publicKey } });
  Object.assign(grown.production, { [id]: { origin, public_key: "" } });
  // The pages may only reach the addresses that vercel.json names, and there the registries stand in a row.
  const last = others.map(id => directory.production[id].origin).findLast(address => vercel.includes(address))!;
  return {
    id, children: children.length, notes,
    files: {
      [`sites/${id}/children.json`]: `${lines(children)}\n`,
      [`sites/${id}/policy.json`]: `${JSON.stringify({ ...rules, sections: rules.sections.map((part, n) => ({ ...part, id: `${name[0]}${n + 1}` })) }, null, 2)}\n`,
      "sites/policies.js": policiesFile([...others, id]),
      "sites/directory.json": `${JSON.stringify(grown, null, 2)}\n`,
      "vercel.json": vercel.replaceAll(last, `${last} ${origin}`),
    } as Record<string, string>,
  };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) try {
  const [name, file] = process.argv.slice(2);
  if (!name || !file) throw new Error("Usage: npm run registry -- Ginkgo my-list.csv");
  const { id, children, notes, files } = newRegistry(name, textOf(readFileSync(file)));
  for (const note of notes) console.log(note);
  for (const [path, text] of Object.entries(files)) keep(path, text);
  console.log(`\n${name} is ${id}, with ${children} children. Its rules are a copy of Fern's: change them in sites/${id}/policy.json.\nTo see it, stop the sites, then run: npm run reset && npm run dev`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
