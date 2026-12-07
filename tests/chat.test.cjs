// The change desk, end to end, with a pretend Claude and a pretend GitHub (no network, no keys):
// the invite code, a request that changes a page on the draft, the preview, and the owner's approval.
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.ANTHROPIC_API_KEY = "test-claude-key";
process.env.GITHUB_TOKEN = "test-github-token";
process.env.CHAT_INVITE_CODE = "invite-for-tests";
process.env.CHAT_APPROVE_CODE = "owner-for-tests";

const { runChange, editablePath } = require("../chat/agent");

// A pretend GitHub: branches of files, kept in memory.
const branches = { main: { "web/index.html": "<html><body><h1>Toast €79</h1></body></html>", "web/studio.css": "body{}", "server.js": "secret" } };
const json = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
let modelSteps = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const address = String(url);
  if (address.startsWith("http://127.0.0.1")) return realFetch(url, init);
  if (address.startsWith("https://api.anthropic.com/")) {
    assert.equal(init.headers["x-api-key"], "test-claude-key");
    return json(modelSteps.shift()(JSON.parse(init.body)));
  }
  const route = address.replace("https://api.github.com/repos/elpidoforo/moment-of-the-night", "");
  const body = init.body ? JSON.parse(init.body) : null;
  let found;
  if ((found = route.match(/^\/git\/ref\/heads\/(\w+)$/))) return branches[found[1]] ? json({ object: { sha: `sha-${found[1]}` } }) : json({}, 404);
  if (route === "/git/refs" && init.method === "POST") { branches[body.ref.replace("refs/heads/", "")] = { ...branches.main }; return json({}, 201); }
  if ((found = route.match(/^\/git\/refs\/heads\/(\w+)$/)) && init.method === "DELETE") { delete branches[found[1]]; return json({}, 204); }
  if ((found = route.match(/^\/git\/trees\/(\w+)/))) return json({ tree: Object.entries(branches[found[1]]).map(([path, text]) => ({ path, type: "blob", size: text.length })) });
  if ((found = route.match(/^\/contents\/(.+?)(?:\?ref=(\w+))?$/))) {
    const file = decodeURIComponent(found[1]);
    if (init.method === "PUT") { branches[body.branch][file] = Buffer.from(body.content, "base64").toString("utf8"); return json({}, 200); }
    const text = branches[found[2]]?.[file];
    return text === undefined ? json({}, 404) : json({ type: "file", sha: `blob-${file}`, content: Buffer.from(text).toString("base64") });
  }
  if (route.startsWith("/compare/")) return json({ commits: [1], files: Object.keys(branches.draft).filter((file) => branches.draft[file] !== branches.main[file]).map((filename) => ({ filename, status: "modified" })) });
  if (route === "/merges") { Object.assign(branches.main, branches.draft); return json({}, 201); }
  throw new Error(`unexpected request ${init.method || "GET"} ${address}`);
};

test("only the site's own text pages can be touched", () => {
  for (const good of ["web/index.html", "web/studio.css", "web/pages/about.html"]) assert.equal(editablePath(good), true, good);
  for (const bad of ["server.js", "web/../server.js", "chat/widget.js", "web/assets/cinema-excerpt.mp4", "/web/index.html", "web/.env", ".env", "web//x.js", 7, null]) assert.equal(editablePath(bad), false, String(bad));
});

test("a request reads, rewrites and reports; refused paths change nothing", async () => {
  const files = { list: async () => [{ path: "web/index.html", size: 10 }, { path: "server.js", size: 5 }], read: async (file) => (file === "web/index.html" ? "<h1>Toast €79</h1>" : null) };
  const steps = [
    (request) => { assert.equal(request.messages.at(-1).content, "Make the Toast €89"); return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "a", name: "list_files", input: {} }, { type: "tool_use", id: "b", name: "read_file", input: { path: "server.js" } }] }; },
    (request) => {
      const results = request.messages.at(-1).content;
      assert.deepEqual(JSON.parse(results[0].content), [{ path: "web/index.html", size: 10 }]);
      assert.match(results[1].content, /^Refused/);
      return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "c", name: "write_file", input: { path: "web/index.html", content: "<h1>Toast €89</h1>" } }, { type: "tool_use", id: "d", name: "write_file", input: { path: "server.js", content: "x" } }] };
    },
    () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "The Toast is now €89 in the preview." }] }),
  ];
  const result = await runChange({ message: "Make the Toast €89", history: [{ role: "assistant", text: "stray" }], files, callModel: async (request) => steps.shift()(request) });
  assert.equal(result.reply, "The Toast is now €89 in the preview.");
  assert.deepEqual([...result.writes], [["web/index.html", "<h1>Toast €89</h1>"]]);
});

test("the whole desk: invite code, request, draft, preview, owner's approval", async () => {
  const { server } = require("../server");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = "";
  const call = async (route, body) => {
    const response = await realFetch(`${base}${route}`, { method: body === undefined ? "GET" : "POST", headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const set of response.headers.getSetCookie()) cookie = [cookie, set.split(";")[0]].filter(Boolean).join("; ");
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data };
  };
  try {
    // The page carries the chat; a stranger can do nothing with it.
    assert.match((await call("/")).data, /__chat\/widget\.js/);
    assert.deepEqual((await call("/api/chat/status")).data, { configured: true, missing: [], entered: false, owner: false, draft: null });
    assert.equal((await call("/api/chat/send", { message: "Make the Toast €89" })).status, 401);
    assert.equal((await call("/preview/")).status, 302);
    assert.equal((await call("/api/chat/enter", { code: "guess" })).status, 403);
    assert.equal((await call("/api/chat/enter", { code: "invite-for-tests" })).status, 200);

    // A request changes the page on the draft, not on the live site.
    modelSteps = [
      () => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "a", name: "read_file", input: { path: "web/index.html" } }] }),
      (request) => { assert.match(request.messages.at(-1).content[0].content, /Toast €79/); return { stop_reason: "tool_use", content: [{ type: "tool_use", id: "b", name: "write_file", input: { path: "web/index.html", content: "<html><body><h1>Toast €89</h1></body></html>" } }] }; },
      () => ({ stop_reason: "end_turn", content: [{ type: "text", text: "Ready in the preview." }] }),
    ];
    const sent = await call("/api/chat/send", { message: "Make the Toast €89", history: [] });
    assert.equal(sent.status, 202);
    let job;
    for (let tries = 0; tries < 50 && (!job || job.data.state === "working"); tries += 1) { await new Promise((resolve) => setTimeout(resolve, 20)); job = await call(`/api/chat/job?id=${sent.data.id}`); }
    assert.deepEqual(job.data, { state: "done", reply: "Ready in the preview.", changed: ["web/index.html"] });
    assert.match(branches.main["web/index.html"], /€79/);
    assert.match(branches.draft["web/index.html"], /€89/);
    assert.deepEqual((await call("/api/chat/status")).data.draft, { files: [{ path: "web/index.html", status: "modified" }], commits: 1 });
    const preview = await call("/preview/");
    assert.match(preview.data, /Toast €89/);
    assert.match(preview.data, /__chat\/widget\.js/);

    // Only the owner's code makes it live.
    assert.equal((await call("/api/chat/approve", { code: "invite-for-tests" })).status, 403);
    assert.match(branches.main["web/index.html"], /€79/);
    assert.deepEqual((await call("/api/chat/approve", { code: "owner-for-tests" })).data, { ok: true, result: "merged" });
    assert.match(branches.main["web/index.html"], /€89/);
    assert.equal(branches.draft, undefined);
    assert.equal((await call("/api/chat/status")).data.draft, null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
