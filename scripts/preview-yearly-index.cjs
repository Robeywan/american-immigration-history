const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { extname, resolve, relative, isAbsolute } = require("node:path");

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

function startPreview(output, { noScripts = false } = {}) {
  const root = resolve(output);
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      const path = decodeURIComponent(url.pathname);
      const file = resolve(root, "." + (path.endsWith("/") ? path + "index.html" : path));
      const inside = relative(root, file);
      if (inside.startsWith("..") || isAbsolute(inside)) {
        response.writeHead(404).end();
        return;
      }
      const body = await readFile(file);
      const headers = { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-store" };
      if (noScripts) headers["Content-Security-Policy"] = "script-src 'none'";
      response.writeHead(200, headers).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolvePreview, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolvePreview({ server, url: "http://127.0.0.1:" + server.address().port }));
  });
}

if (require.main === module) {
  const [output, flag] = process.argv.slice(2);
  if (!output) throw new Error("Specify the generated site directory.");
  startPreview(output, { noScripts: flag === "--no-scripts" }).then(({ url }) => console.log(url));
}

module.exports = { startPreview };
