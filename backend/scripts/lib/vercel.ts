import { spawn } from "node:child_process";
import { DIRECTORY, type SiteId } from "../../src/platform/directory.ts";

/** Every site is a Vercel project of its own, named like its address. */
export const projectOf = (id: SiteId): string => new URL(DIRECTORY.production[id].origin).hostname.replace(/\.vercel\.app$/, "");

/** Runs one version of Vercel's command line. A secret goes in through `input`, because other programs can read a command. */
export const vercel = (command: string, { cwd, env, input = "" }: { cwd?: string; env?: Record<string, string>; input?: string } = {}): Promise<string> => new Promise((done, failed) => {
  const child = spawn(`npx --yes vercel@64.3.1 ${command}`, { cwd, shell: true, env: { ...process.env, VERCEL_TELEMETRY_DISABLED: "1", ...env } });
  let printed = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", part => { printed += part; });
  child.on("close", code => code === 0 ? done(printed) : failed(new Error(`vercel ${command}\n${printed}`)));
  child.stdin.end(input);
});
