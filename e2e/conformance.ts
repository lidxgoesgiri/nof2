// Runs the contest's own checker on our pages, at the commit that agents/official.json names. The sites have to run already.
// Usage: npm run conformance             one page of each kind, on this computer
//        npm run conformance -- --all    all sixteen pages, and writes evidence/conformance.json
//        add --online to check the sites on the internet instead
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { networksOf } from "../agents/build.mjs";
import official from "../agents/official.json" with { type: "json" };
import directory from "../sites/directory.json" with { type: "json" };

type Report = { url: string; result: string; summary: string; check_version: string; checked_at: string; checks: { code: string; status: string; title: string; findings: { status: string; message: string }[] }[] };
const all = process.argv.includes("--all"), online = process.argv.includes("--online"), AT_ONCE = 4;

const checkout = fileURLToPath(new URL(".contest/", import.meta.url)), git = (...args: string[]) => execFileSync("git", ["-C", checkout, ...args], { stdio: "pipe" });
mkdirSync(checkout, { recursive: true });
git("init", "--quiet");
try { git("cat-file", "-e", `${official.commit}^{commit}`); } catch { git("fetch", "--quiet", "--depth", "1", official.repository, official.commit); }
git("checkout", "--quiet", "--force", official.commit);

const pages = Object.keys(directory.sites).filter(id => all || ["home-a", "reg-1"].includes(id)).flatMap(id => networksOf(id, online ? "production" : "local").map(({ folder }) => {
  const { origin } = directory[online ? "production" : "local"][id as "home-a"];
  return `${origin}/${folder && `${folder}/`}`;
}));

const check = async (url: string): Promise<Report> => {
  // The checker ends with 1 when a page fails. Its report is still there then.
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [`${checkout}conformance/check_site.mjs`, url, "--json", ...(online ? [] : ["--local-site"])], { maxBuffer: 2 ** 26 }).catch(error => error);
  try { return JSON.parse(stdout); } catch { throw new Error(`The checker gave no report on ${url}: ${stderr || stdout}`); }
};
const reports: Report[] = [], queue = pages.entries();
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (const [place, url] of queue) {
    const report = reports[place] = await check(url), open = report.checks.filter(({ status }) => status !== "pass");
    console.log([`${report.result} ${url} (${report.checks.length - open.length} of ${report.checks.length} without a remark)`, ...open.flatMap(({ code, findings }) => findings.filter(({ status }) => status !== "pass" && status !== "info").map(({ status, message }) => `     ${status} ${code}: ${message}`))].join("\n"));
  }
}));

if (all) writeFileSync(new URL("../evidence/conformance.json", import.meta.url), `${JSON.stringify({
  checker: `${official.repository.replace(/\.git$/, "")}/blob/${official.commit}/conformance/check_site.mjs`, version: reports[0]!.check_version, checked_at: reports[0]!.checked_at,
  pages: reports.map(({ url, result, checks }) => ({ url, result, passed: checks.filter(({ status }) => status === "pass").length, of: checks.length, remarks: checks.filter(({ status }) => status !== "pass").map(({ code, status, title }) => `${status} ${code}: ${title}`) })),
}, null, 2)}\n`);
if (reports.some(({ result }) => result !== "PASS")) process.exitCode = 1;
