// Builds docs/PRD.pdf and docs/AI_Development_Report.pdf from the HTML sources,
// filling in the deployment URL. Uses Microsoft Edge or Google Chrome in headless mode.
// Usage: node docs/build-pdf.mjs https://your-app.vercel.app
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const url = process.argv[2] || "(Vercel URL: add after deployment)";
const browsers = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
];
const browser = browsers.find((b) => existsSync(b));
if (!browser) throw new Error("No Edge or Chrome found for printing PDFs.");

const tmp = path.join(here, ".build");
mkdirSync(tmp, { recursive: true });
copyFileSync(path.join(here, "src/style.css"), path.join(tmp, "style.css"));
for (const [src, out] of [["PRD.html", "PRD.pdf"], ["AI_Report.html", "AI_Development_Report.pdf"]]) {
  const html = readFileSync(path.join(here, "src", src), "utf8").replaceAll("{{VERCEL_URL}}", url);
  const file = path.join(tmp, src);
  writeFileSync(file, html);
  execFileSync(browser, ["--headless", "--disable-gpu", "--no-pdf-header-footer", `--print-to-pdf=${path.join(here, out)}`, pathToFileURL(file).href], { stdio: "ignore" });
  console.log(`wrote docs/${out}`);
}
rmSync(tmp, { recursive: true, force: true });
