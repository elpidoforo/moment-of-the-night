// Serves the demo in app/ as it is (no accounts, no orders, no payment): the first thing on Railway, so the
// owner can open the demo by a link. The real application will be built under web/ (see CLAUDE.md).
// No packages: Node's own http and fs. Video is served by byte range, which iPhones need to play it.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "app");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

function resolve(urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  const file = path.normalize(path.join(ROOT, decoded === "/" ? "index.html" : decoded));
  // Nothing outside app/ is ever served.
  return file === ROOT || file.startsWith(ROOT + path.sep) ? file : null;
}

const server = http.createServer((req, res) => {
  if (req.url === "/healthz") { res.writeHead(200, { "content-type": "text/plain" }); return void res.end("ok"); }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return void res.end(); }
  const file = resolve(req.url || "/");
  fs.stat(file || "", (error, stat) => {
    if (error || !file || !stat.isFile()) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); return void res.end("Not found"); }
    const headers = { "content-type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "accept-ranges": "bytes", "x-content-type-options": "nosniff", "cache-control": "no-cache" };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) { res.writeHead(416, { "content-range": `bytes */${stat.size}` }); return void res.end(); }
      res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${stat.size}`, "content-length": end - start + 1 });
      return void (req.method === "HEAD" ? res.end() : fs.createReadStream(file, { start, end }).pipe(res));
    }
    res.writeHead(200, { ...headers, "content-length": stat.size });
    return void (req.method === "HEAD" ? res.end() : fs.createReadStream(file).pipe(res));
  });
});

server.listen(Number(process.env.PORT) || 8080, "0.0.0.0", () => console.log(`[demo] serving app/ on ${server.address().port}`));
