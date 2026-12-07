// The Moment of the Night on Railway.
//  1. The website in web/: what we sell, and "Your film", where a customer gives us the names, the photographs
//     and the story. Orders are kept by orders.js; the customer follows theirs by a private link (film.html); the
//     studio page (studio.html, with the studio code) is where we read them, send the script and deliver.
//     The kit's first demo stays as it was, under /demo/ (app/).
//  2. The change desk: a chat that floats over every page (chat/widget.js). Someone the owner trusts writes what
//     to change; Claude rewrites the site's pages on a "draft" branch (chat/agent.js, chat/github.js); the draft is
//     shown under /preview/ and goes live only when the owner approves it. See chat/README.md.
// No packages: Node's own http, fs and crypto, and fetch. Video is served by byte range, which iPhones need.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { runChange, editablePath } = require("./chat/agent");
const github = require("./chat/github");

const orders = require("./orders");

const ROOT = path.join(__dirname, "web");
const DEMO = path.join(__dirname, "app");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const WIDGET_TAG = '<script src="/__chat/widget.js" defer></script>';

/* ---------- The change desk's settings (all in Railway variables; nothing is in the code) ---------- */

const env = (name) => (process.env[name] || "").trim();
const MODEL = env("CLAUDE_MODEL") || "claude-sonnet-5-5";
const PER_HOUR = Number(env("CHAT_MAX_PER_HOUR")) || 20;
/** What is still missing before the chat can work, by the names of the variables. */
const missing = () => ["ANTHROPIC_API_KEY", "GITHUB_TOKEN", "CHAT_INVITE_CODE", "CHAT_APPROVE_CODE"].filter((name) => !env(name));

const same = (a, b) => { const [x, y] = [Buffer.from(String(a)), Buffer.from(String(b))]; return x.length === y.length && crypto.timingSafeEqual(x, y); };
const seal = (what) => crypto.createHmac("sha256", `${env("CHAT_INVITE_CODE")}|${env("CHAT_APPROVE_CODE")}`).update(what).digest("hex");
// The studio page has its own code (STUDIO_CODE), apart from the change desk's.
const studioSeal = () => crypto.createHmac("sha256", env("STUDIO_CODE")).update("studio").digest("hex");
const inStudio = (req) => Boolean(env("STUDIO_CODE")) && same(cookies(req).mn_studio || "", studioSeal());
const cookies = (req) => Object.fromEntries((req.headers.cookie || "").split(";").map((part) => part.trim().split("=")).filter((pair) => pair.length === 2));
/** Whether this browser has given the invite code ("in") or the owner's code ("owner"). */
const has = (req, what) => Boolean(env("CHAT_INVITE_CODE")) && same(cookies(req)[`mn_${what}`] || "", seal(what));
const setCookie = (res, what) => res.setHeader("set-cookie", `mn_${what}=${seal(what)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${14 * 86400}`);

function send(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "content-length": Buffer.byteLength(text) });
  res.end(text);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on("data", (part) => { size += part.length; if (size > 200_000) { reject(new Error("too large")); req.destroy(); } else parts.push(part); });
    req.on("end", () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {}); } catch { reject(new Error("not JSON")); } });
    req.on("error", reject);
  });
}

async function callModel({ system, messages, tools }) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 16000, system, messages, tools }),
  });
  if (!response.ok) throw new Error(`Claude answered ${response.status}: ${(await response.text().catch(() => "")).slice(0, 200)}`);
  return response.json();
}

// One request at a time, and a limit an hour, so a mistake or a stranger cannot run up the bill.
const jobs = new Map();
let working = false;
let recent = [];

async function work(job, message, history) {
  try {
    const branch = await github.workingBranch();
    const result = await runChange({
      message, history, callModel,
      files: { list: () => github.listFiles(branch), read: async (file) => (await github.readFile(file, branch))?.text ?? null },
    });
    const changed = result.writes.size ? await github.writeDraft(result.writes, message.replace(/\s+/g, " ")) : [];
    Object.assign(job, { state: "done", reply: result.reply, changed });
    console.log(`[chat] request done: ${changed.length} file(s) to the draft`);
  } catch (error) {
    console.warn("[chat]", error instanceof Error ? error.message : error);
    Object.assign(job, { state: "failed", reply: "Something went wrong while making this change. Nothing was changed. Please try again, or tell the owner." });
  } finally {
    working = false;
  }
}

async function chatApi(req, res, route) {
  if (route === "status" && req.method === "GET") {
    const lacks = missing();
    const entered = has(req, "in");
    let draft = null;
    if (entered && !lacks.length) draft = await github.draftState().catch(() => null);
    return send(res, 200, { configured: !lacks.length, missing: lacks, entered, owner: has(req, "owner"), draft });
  }
  if (req.method !== "POST" && route !== "job") return send(res, 405, { error: "method" });
  if (missing().length) return send(res, 503, { error: "not-configured", missing: missing() });
  const body = req.method === "POST" ? await readBody(req).catch(() => null) : {};
  if (body === null) return send(res, 400, { error: "bad-request" });

  if (route === "enter") {
    if (!same(body.code || "", env("CHAT_INVITE_CODE"))) return send(res, 403, { error: "wrong-code" });
    setCookie(res, "in");
    return send(res, 200, { ok: true });
  }
  if (!has(req, "in")) return send(res, 401, { error: "enter-first" });

  if (route === "send") {
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (message.length < 3 || message.length > 4000) return send(res, 400, { error: "message" });
    if (working) return send(res, 409, { error: "busy" });
    recent = recent.filter((at) => Date.now() - at < 3600_000);
    if (recent.length >= PER_HOUR) return send(res, 429, { error: "limit" });
    recent.push(Date.now());
    working = true;
    const id = crypto.randomBytes(12).toString("hex");
    const job = { state: "working", at: Date.now() };
    jobs.set(id, job);
    for (const [key, old] of jobs) if (Date.now() - old.at > 3600_000) jobs.delete(key);
    void work(job, message, Array.isArray(body.history) ? body.history : []);
    return send(res, 202, { id });
  }
  if (route === "job") {
    const job = jobs.get(new URL(req.url, "http://x").searchParams.get("id") || "");
    return job ? send(res, 200, { state: job.state, reply: job.reply, changed: job.changed }) : send(res, 404, { error: "no-job" });
  }
  if (route === "approve" || route === "discard") {
    // Only the owner's code makes a draft live or throws it away.
    if (!has(req, "owner")) {
      if (!same(body.code || "", env("CHAT_APPROVE_CODE"))) return send(res, 403, { error: "owner-code" });
      setCookie(res, "owner");
    }
    if (working) return send(res, 409, { error: "busy" });
    if (route === "discard") { await github.discardDraft(); return send(res, 200, { ok: true, result: "discarded" }); }
    const result = await github.approveDraft();
    console.log(`[chat] approve: ${result}`);
    return send(res, result === "conflict" ? 409 : 200, { ok: result !== "conflict", result });
  }
  return send(res, 404, { error: "no-route" });
}

/* ---------- Orders: the customer's side and the studio's ---------- */

function readBytes(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on("data", (part) => { size += part.length; if (size > limit) { reject(new Error("too large")); req.resume(); } else parts.push(part); });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}
// A stranger cannot fill the disk: a few new orders an hour from one address.
const newOrders = new Map();
function mayOrder(req) {
  const from = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  const times = (newOrders.get(from) || []).filter((at) => Date.now() - at < 3600_000);
  if (times.length >= 6) return false;
  newOrders.set(from, [...times, Date.now()]);
  return true;
}
const studioView = (order) => ({ ...order, token: undefined, link: `/film.html?o=${order.id}&t=${order.token}` });

async function ordersApi(req, res, parts, query) {
  // What the pages need to know about the site itself.
  if (parts[0] === "site" && req.method === "GET") return send(res, 200, { contact: env("CONTACT_LINE"), studio: Boolean(env("STUDIO_CODE")) });

  if (parts[0] === "orders") {
    if (parts.length === 1 && req.method === "POST") {
      if (!mayOrder(req)) return send(res, 429, { error: "limit" });
      const made = orders.create(await readBody(req).catch(() => null));
      if (!made.ok) return send(res, 400, { error: "fields", fields: made.errors });
      console.log(`[orders] new order ${made.order.id}`);
      return send(res, 201, { id: made.order.id, token: made.order.token });
    }
    // Everything else about an order needs its own token.
    const order = orders.getWithToken(parts[1], query.get("t") || "");
    if (!order) return send(res, 404, { error: "no-order" });
    if (parts.length === 2 && req.method === "GET") return send(res, 200, orders.customerView(order));
    if (parts[2] === "photos" && req.method === "PUT") {
      const bytes = await readBytes(req, orders.MAX_PHOTO).catch(() => null);
      if (!bytes) return send(res, 413, { error: "size" });
      const added = orders.addPhoto(order, Number(query.get("person")), bytes);
      return send(res, added.ok ? 201 : 400, added.ok ? { ok: true, photos: orders.customerView(order).photos } : { error: added.error });
    }
    if ((parts[2] === "approve" || parts[2] === "change") && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      const done = parts[2] === "approve" ? orders.approve(order, body.version) : orders.requestChange(order, body.version, body.text);
      return send(res, done.ok ? 200 : done.error === "stale" ? 409 : 400, done.ok ? orders.customerView(done.order) : { error: done.error });
    }
    return send(res, 404, { error: "no-route" });
  }

  if (parts[0] === "studio") {
    if (!env("STUDIO_CODE")) return send(res, 503, { error: "not-configured" });
    if (parts[1] === "enter" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}));
      if (!same(body.code || "", env("STUDIO_CODE"))) return send(res, 403, { error: "wrong-code" });
      res.setHeader("set-cookie", `mn_studio=${studioSeal()}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${14 * 86400}`);
      return send(res, 200, { ok: true });
    }
    if (!inStudio(req)) return send(res, 401, { error: "enter-first" });
    if (parts[1] !== "orders") return send(res, 404, { error: "no-route" });
    if (parts.length === 2 && req.method === "GET") return send(res, 200, { orders: orders.list().map((order) => ({ id: order.id, state: order.state, created: order.created, people: order.people, event: order.event, photos: order.photos.length, scripts: order.scripts.length })) });
    const order = orders.get(parts[2]);
    if (!order) return send(res, 404, { error: "no-order" });
    if (parts.length === 3 && req.method === "GET") return send(res, 200, studioView(order));
    if (parts[3] === "photo" && req.method === "GET") {
      const photo = orders.photoPath(order, parts[4] || "");
      if (!photo) return send(res, 404, { error: "no-photo" });
      res.writeHead(200, { "content-type": photo.type, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-disposition": `inline; filename="${parts[4]}"` });
      return void fs.createReadStream(photo.path).pipe(res);
    }
    if (req.method === "POST" && (parts[3] === "script" || parts[3] === "state")) {
      const body = await readBody(req).catch(() => ({}));
      const done = parts[3] === "script" ? orders.addScript(order, body) : orders.setState(order, body);
      return send(res, done.ok ? 200 : 400, done.ok ? studioView(done.order) : { error: done.error });
    }
  }
  return send(res, 404, { error: "no-route" });
}

/* ---------- The pages ---------- */

function resolve(urlPath, root = ROOT) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath.split("?")[0]); } catch { return null; }
  const file = path.normalize(path.join(root, decoded === "/" || decoded === "" ? "index.html" : decoded));
  // Nothing outside the folder is ever served.
  return file === root || file.startsWith(root + path.sep) ? file : null;
}
const withWidget = (html) => (html.includes("</body>") ? html.replace("</body>", `${WIDGET_TAG}</body>`) : html + WIDGET_TAG);

function serveFile(req, res, file) {
  fs.stat(file || "", (error, stat) => {
    if (error || !file || !stat.isFile()) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); return void res.end("Not found"); }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const headers = { "content-type": type, "x-content-type-options": "nosniff", "cache-control": "no-cache" };
    if (type.startsWith("text/html")) {
      const html = Buffer.from(withWidget(fs.readFileSync(file, "utf8")), "utf8");
      res.writeHead(200, { ...headers, "content-length": html.length });
      return void res.end(req.method === "HEAD" ? undefined : html);
    }
    headers["accept-ranges"] = "bytes";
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
}

/** The draft, as it would look live: its changed pages from the draft branch, everything else (film, pictures) as it is. */
async function servePreview(req, res, rest) {
  if (!has(req, "in")) { res.writeHead(302, { location: "/" }); return void res.end(); }
  const file = resolve(rest || "/");
  if (!file) { res.writeHead(404); return void res.end("Not found"); }
  const relative = `web/${path.relative(ROOT, file).split(path.sep).join("/")}`;
  if (editablePath(relative) && !missing().length) {
    const draft = (await github.branchSha(github.DRAFT).catch(() => null)) ? await github.readFile(relative, github.DRAFT).catch(() => null) : null;
    if (draft) {
      const type = TYPES[path.extname(file).toLowerCase()] || "text/plain; charset=utf-8";
      const text = Buffer.from(type.startsWith("text/html") ? withWidget(draft.text) : draft.text, "utf8");
      res.writeHead(200, { "content-type": type, "x-content-type-options": "nosniff", "cache-control": "no-store", "content-length": text.length });
      return void res.end(text);
    }
  }
  return serveFile(req, res, file);
}

const server = http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/healthz") { res.writeHead(200, { "content-type": "text/plain" }); return void res.end("ok"); }
  if (url.startsWith("/api/") && !url.startsWith("/api/chat/")) return void ordersApi(req, res, url.slice(5).split("/").filter(Boolean), new URL(req.url, "http://x").searchParams).catch((error) => { console.warn("[orders]", error instanceof Error ? error.message : error); if (!res.headersSent) send(res, 500, { error: "server" }); });
  if (url.startsWith("/api/chat/")) return void chatApi(req, res, url.slice("/api/chat/".length)).catch((error) => { console.warn("[chat]", error instanceof Error ? error.message : error); if (!res.headersSent) send(res, 500, { error: "server" }); });
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return void res.end(); }
  if (url === "/__chat/widget.js") return serveFile(req, res, path.join(__dirname, "chat", "widget.js"));
  if (url === "/preview" || url.startsWith("/preview/")) return void servePreview(req, res, url.slice("/preview".length)).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end("Preview unavailable"); } });
  // The kit's first demo, as it was.
  if (url === "/demo") { res.writeHead(302, { location: "/demo/" }); return void res.end(); }
  if (url.startsWith("/demo/")) return serveFile(req, res, resolve(url.slice("/demo".length), DEMO));
  return serveFile(req, res, resolve(req.url || "/"));
});

// Says at the start whether the orders can be kept (a volume that cannot be written to would lose them silently).
function checkStorage() {
  const folder = process.env.DATA_DIR || path.join(__dirname, "data");
  try {
    fs.mkdirSync(path.join(folder, "orders"), { recursive: true });
    const probe = path.join(folder, `.probe-${process.pid}`);
    fs.writeFileSync(probe, "ok"); fs.unlinkSync(probe);
    console.log(`[orders] storage ready at ${folder}${process.env.DATA_DIR ? "" : " (not a volume: orders are lost at the next deployment)"}; ${orders.list().length} order(s)`);
  } catch (error) {
    console.error(`[orders] STORAGE NOT WRITABLE at ${folder}: ${error instanceof Error ? error.message : error}`);
  }
}

if (require.main === module) { checkStorage(); }
if (require.main === module) server.listen(Number(process.env.PORT) || 8080, "0.0.0.0", () => console.log(`[site] serving web/ on ${server.address().port}; change desk ${missing().length ? `waiting for ${missing().join(", ")}` : `ready (${MODEL})`}`));
module.exports = { server, withWidget };
