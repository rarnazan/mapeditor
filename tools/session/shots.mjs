import { startStaticServer, REPO_ROOT } from "../../core/render/server.mjs";
import { launchHeadlessBrowser } from "../../core/render/browser.mjs";
const [aspect, outDir, ...times] = process.argv.slice(2);
const srv = await startStaticServer({ rootDir: REPO_ROOT });
const br = await launchHeadlessBrowser();
const vp = aspect === "9:16" ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
const ctx = await br.newContext({ viewport: vp });
const page = await ctx.newPage();
page.on("console", m => { if (m.type() === "error") console.log("console:", m.text()); });
page.on("pageerror", e => console.log("pageerror:", e.message));
await page.goto(`${srv.baseUrl}/projects/${process.env.PROJ || "osmanli"}/index.html?aspect=${encodeURIComponent(aspect)}&capture=1`, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.READY === true, null, { timeout: 30000 });
for (const t of times) {
  await page.evaluate((t) => window.seekTo(Number(t)), t);
  const el = await page.$("canvas");
  await el.screenshot({ path: `${outDir}/s_${t.replace(".", "_")}.png` });
}
await br.close(); await srv.close();
