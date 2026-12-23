// Measures how fast and how smooth the front page is on a middling phone: a processor four times slower than this one, 1.6 Mbps, and 150 ms to the server and back.
// The sites have to run already. Let nothing else run beside it, because it measures time.
// Usage: npm run speed                the front page on this computer
//        npm run speed -- --online    the one on the internet
//        add --keep to write evidence/speed.json
import { chromium, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import directory from "../sites/directory.json" with { type: "json" };

const { origin } = directory[process.argv.includes("--online") ? "production" : "local"]["home-a"], SLOWER = 4, PHONE = { width: 375, height: 812 }, DESK = { width: 1440, height: 900 };
const LIMITS = { largest_text_ms: 2000, layout_shift: .05, slowest_press_ms: 200, late_frames_percent: 5, longest_task_ms: 100, first_script_kb: 8, later_scripts_kb: 40, style_kb: 30, fonts_kb: 100, drawings_kb: 40 };
// The processor draws everything. A graphics card can stop for half a second the first time any page asks it for an effect, and that would be measured instead.
const browser = await chromium.launch({ channel: "chrome", args: ["--disable-gpu"] });
const middle = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1]!, kb = (bytes: number) => Math.round(bytes / 102.4) / 10;

const open = async (viewport: { width: number; height: number }, network: boolean) => {
  const page = await browser.newPage({ viewport }), session = await page.context().newCDPSession(page);
  page.setDefaultTimeout(15_000);
  await page.addInitScript(() => {
    const seen = Object.assign(window as any, { largest: 0, shifted: 0, presses: [] as number[] });
    new PerformanceObserver(list => { for (const { startTime } of list.getEntries()) seen.largest = startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    // Every shift is added up, which is never less than the browser's own figure for the worst five seconds.
    new PerformanceObserver(list => { for (const one of list.getEntries() as any[]) if (!one.hadRecentInput) seen.shifted += one.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver(list => { for (const one of list.getEntries() as any[]) if (one.interactionId) seen.presses.push(one.duration); }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  });
  await session.send("Emulation.setCPUThrottlingRate", { rate: SLOWER });
  if (network) await session.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: .75e6 / 8 });
  return page;
};
const ready = (page: Page) => page.getByPlaceholder("Type a request…").waitFor();

/** One first visit on a phone: when the title stands there, how much jumps on the way down the page, and how long the slowest press on the way in takes until the next picture. */
const visit = async () => {
  const page = await open(PHONE, true);
  await page.goto(`${origin}/`);
  await ready(page);
  await page.getByRole("button", { name: "Play it once more" }).waitFor();
  const largest = await page.evaluate(() => (window as any).largest);
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) { scrollTo({ top: y, behavior: "instant" }); await new Promise(done => setTimeout(done, 60)); } });
  const shifted = await page.evaluate(() => { scrollTo({ top: 0, behavior: "instant" }); return (window as any).shifted; });
  await page.getByRole("button", { name: "Play it once more" }).click();
  await page.getByRole("button", { name: "Pause motion" }).click();
  await page.getByRole("button", { name: "Play motion" }).click();
  await page.locator(".hero").getByRole("link", { name: "Open the demo" }).click();
  await page.getByRole("button", { name: "Tick all 6 registries" }).click();
  await page.getByRole("checkbox", { name: "Tremor", exact: true }).check();
  await page.getByRole("link", { name: "Wishes" }).click();
  await page.getByRole("button", { name: "Video call" }).click();
  await page.waitForTimeout(500);
  const slowest = await page.evaluate(() => Math.max(...(window as any).presses));
  await page.context().close();
  return { largest, shifted, slowest };
};

/** Scrolls through the whole main scene, six pixels with every picture the browser draws, and counts the pictures that came more than half a beat after their time. */
const smoothness = async (viewport: { width: number; height: number }) => {
  const page = await open(viewport, false);
  await page.goto(`${origin}/`);
  await ready(page);
  await page.getByRole("button", { name: "Play it once more" }).waitFor();
  const { gaps, tasks, beat } = await page.evaluate(async () => {
    const scene = document.querySelector<HTMLElement>("#same")!, stage = scene.querySelector<HTMLElement>(".stage")!, tasks: number[] = [], gaps: number[] = [];
    if (getComputedStyle(stage).position !== "sticky") throw new Error("The main scene does not move in this window.");
    new PerformanceObserver(list => { for (const { duration } of list.getEntries()) tasks.push(Math.round(duration)); }).observe({ type: "longtask" });
    const from = scene.offsetTop, to = from + scene.offsetHeight - stage.offsetHeight;
    const pictures = (each: () => boolean) => new Promise<number[]>(done => {
      const all: number[] = [];
      let last = 0;
      const step = (now: number) => { if (last) all.push(now - last); last = now; if (each()) requestAnimationFrame(step); else done(all); };
      requestAnimationFrame(step);
    });
    scrollTo({ top: from, behavior: "instant" });
    await new Promise(done => setTimeout(done, 800));
    let rest = 40;
    const beat = (await pictures(() => rest-- > 0)).sort((a, b) => a - b)[20]!;
    tasks.length = 0;
    gaps.push(...await pictures(() => { scrollBy({ top: 6, behavior: "instant" }); return scrollY < to; }));
    await new Promise(done => setTimeout(done, 300));
    return { gaps, tasks, beat };
  });
  await page.context().close();
  const late = gaps.filter(gap => gap > 1.5 * beat).length;
  return { window: `${viewport.width} x ${viewport.height}`, pictures: gaps.length, one_every_ms: Math.round(beat * 10) / 10, late, late_frames_percent: Math.round(late / gaps.length * 1000) / 10, slowest_ms: Math.round(Math.max(...gaps)), longest_task_ms: Math.max(0, ...tasks) };
};

/** What this site sends for the front page and the rooms behind it, packed as a host packs it. The contest's own runtime is counted apart. */
const weight = async () => {
  const page = await browser.newPage(), files: Promise<{ path: string; body: Buffer }>[] = [];
  page.on("response", answer => { const { origin: from, pathname: path } = new URL(answer.url()); if (from === origin && !path.startsWith("/api/")) files.push(answer.body().then(body => ({ path, body }))); });
  await page.goto(`${origin}/`, { waitUntil: "networkidle" });
  const all = await Promise.all(files), first = /^\/page\/(early|landing|motion)\.js$/;
  const sum = (wanted: (path: string) => boolean) => kb(all.filter(({ path }) => wanted(path)).reduce((bytes, { path, body }) => bytes + (path.endsWith(".woff2") ? body.length : gzipSync(body).length), 0));
  const page_html = all.find(({ path }) => path === "/")!.body.toString();
  await page.context().close();
  return {
    first_script_kb: sum(path => first.test(path)), later_scripts_kb: sum(path => /\.m?js$/.test(path) && !first.test(path) && !path.startsWith("/runtime/")), contest_runtime_kb: sum(path => path.startsWith("/runtime/")),
    style_kb: sum(path => path.endsWith(".css")), fonts_kb: sum(path => path.endsWith(".woff2")), html_kb: sum(path => path === "/"), drawings_kb: kb((page_html.match(/<svg.*?<\/svg>/gs) ?? []).join("").length),
  };
};

const visits = [await visit(), await visit(), await visit()], scene = [await smoothness(DESK), await smoothness(PHONE)];
const found = {
  largest_text_ms: Math.round(middle(visits.map(({ largest }) => largest))), layout_shift: Math.round(Math.max(...visits.map(({ shifted }) => shifted)) * 1000) / 1000, slowest_press_ms: middle(visits.map(({ slowest }) => slowest)),
  late_frames_percent: Math.max(...scene.map(({ late_frames_percent }) => late_frames_percent)), longest_task_ms: Math.max(...scene.map(({ longest_task_ms }) => longest_task_ms)), ...await weight(),
};
const report = { page: `${origin}/`, browser: `Chrome ${browser.version()}`, measured_at: new Date().toISOString(), as: `a processor ${SLOWER} times slower, 1.6 Mbps, 150 ms`, found, limits: LIMITS, main_scene: scene };
await browser.close();

for (const [name, limit] of Object.entries(LIMITS)) console.log(`${found[name as keyof typeof LIMITS] <= limit ? "ok  " : "OVER"} ${name}: ${found[name as keyof typeof LIMITS]} (at most ${limit})`);
console.table(scene);
if (process.argv.includes("--keep")) writeFileSync(new URL("../evidence/speed.json", import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
if (Object.entries(LIMITS).some(([name, limit]) => found[name as keyof typeof LIMITS] > limit)) process.exitCode = 1;
