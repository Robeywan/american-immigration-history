const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { chromium } = require("playwright");
const { startPreview } = require("./preview-yearly-index.cjs");

const [source, build] = process.argv.slice(2);
assert.ok(source && build, "Specify the site source and generated directories.");
const archive = require(resolve(source, "year-data.js"));
const routes = ["/", "/state/2004/", "/about/", "/sources/"];
const backdrops = new Set([archive.yearBackdrop(archive.lastYear).file]);
for (let year = archive.firstYear; year <= archive.lastYear; year += 1) {
  const { file } = archive.yearBackdrop(year);
  if (backdrops.has(file)) continue;
  backdrops.add(file);
  routes.push("/year/" + year + "/");
}

async function measure(hero, page) {
  await hero.locator("img").evaluate((image) => image.decode());
  const text = await hero.evaluate((element) => {
    const frame = element.getBoundingClientRect();
    return [...element.querySelectorAll(".hero-content > p, .hero-content h1, .hero-credit")].map((label) => {
      const style = getComputedStyle(label);
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = [...range.getClientRects()].filter((line) => line.width && line.height)
        .map((line) => [line.left - frame.left, line.top - frame.top, line.right - frame.left, line.bottom - frame.top]);
      const size = parseFloat(style.fontSize);
      const required = size >= 24 || (size >= 18.67 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
      // Hide only the glyphs so the screenshot retains the rendered photograph and overlay.
      label.style.setProperty("-webkit-text-fill-color", "transparent", "important");
      return { label: label.textContent.trim(), color: style.color, required, lines };
    });
  });

  const background = "data:image/png;base64," + (await hero.screenshot()).toString("base64");
  return page.evaluate(async ({ background, text }) => {
    const image = new Image();
    image.src = background;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    function linear(channel) {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }
    const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

    return text.map(({ label, color, required, lines }) => {
      const foreground = luminance(...color.match(/\d+/g).slice(0, 3).map(Number));
      let minimum = 21;
      for (const [left, top, right, bottom] of lines) {
        for (let y = Math.max(0, Math.floor(top)); y < Math.min(image.height, Math.ceil(bottom)); y += 1) {
          for (let x = Math.max(0, Math.floor(left)); x < Math.min(image.width, Math.ceil(right)); x += 1) {
            const index = (y * image.width + x) * 4;
            const underText = luminance(pixels[index], pixels[index + 1], pixels[index + 2]);
            const contrast = (Math.max(foreground, underText) + 0.05) / (Math.min(foreground, underText) + 0.05);
            minimum = Math.min(minimum, contrast);
          }
        }
      }
      return { label, required, minimum };
    });
  }, { background, text });
}

async function verify() {
  const { url, server } = await startPreview(build);
  let browser;
  try {
    browser = await chromium.launch(process.env.WCAG_BROWSER ? { executablePath: process.env.WCAG_BROWSER } : {});
    const failures = [];
    const widths = [320, 470, 640, 768, 1366];
    for (const width of widths) {
      const page = await browser.newPage({ viewport: { width, height: 920 }, serviceWorkers: "block" });
      await page.route("**/*", (route) => route.request().url().startsWith(url + "/") ? route.continue() : route.abort());
      for (const route of routes) {
        await page.goto(url + route);
        const results = await measure(page.locator(".page-hero:visible").first(), page);
        failures.push(...results.filter((result) => result.minimum < result.required)
          .map((result) => ({ route, width, ...result, minimum: Math.round(result.minimum * 100) / 100 })));
      }
      await page.close();
    }
    assert.deepEqual(failures, [], "Hero text and credits must meet contrast over the rendered photographs.");
    console.log("Verified headline, introduction and photo credit contrast in " + routes.length * widths.length + " rendered cases.");
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
