// A customer's order from the form to the delivered film, on a temporary folder: what is kept, what is refused,
// and that a customer only ever reaches their own order.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "moment-orders-"));
process.env.STUDIO_CODE = "studio-for-tests";
const orders = require("../orders");

const good = () => ({
  people: [{ name: "Ελένη", say: "e-LEH-nee" }, { name: "Μάρκος" }],
  contact: { name: "Eleni P.", email: "Eleni@Example.com", phone: "+357 99 000000", role: "couple" },
  event: { date: "2027-06-12", venue: "Ayia Napa", language: "el" },
  story: { began: "We met at a padel court in Larnaca.", detail: "He always loses his car keys.", ending: "We run out of the sea towards the doors.", avoid: "", style: "spy" },
  consent: { adults: true, agreed: true },
});
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);

test("an order needs names, an email, the story and both ticks", () => {
  assert.deepEqual(orders.cleanOrder({}).errors, ["name1", "name2", "email", "began", "detail", "ending", "consent"]);
  assert.deepEqual(orders.cleanOrder({ ...good(), consent: { adults: true, agreed: false } }).errors, ["consent"]);
  const made = orders.cleanOrder(good());
  assert.equal(made.ok, true);
  assert.equal(made.order.people[0].name, "Ελένη");
  assert.equal(made.order.contact.email, "eleni@example.com");
});

test("from the form to the delivered film", () => {
  const { order } = orders.create(good());
  assert.match(order.id, /^[a-f0-9]{12}$/);
  assert.equal(orders.getWithToken(order.id, "wrong"), null);
  assert.equal(orders.getWithToken(order.id, order.token).id, order.id);

  // Photos: only real pictures, by their bytes, and a limit for each person.
  assert.deepEqual(orders.addPhoto(order, 0, Buffer.from("<script>")), { ok: false, error: "type" });
  assert.deepEqual(orders.addPhoto(order, 2, JPEG), { ok: false, error: "person" });
  const added = orders.addPhoto(order, 0, JPEG);
  assert.equal(added.ok, true);
  assert.equal(fs.existsSync(orders.photoPath(order, added.file).path), true);
  assert.equal(orders.photoPath(order, "../../etc/passwd"), null);
  for (let more = 0; more < 7; more += 1) orders.addPhoto(order, 0, JPEG);
  assert.deepEqual(orders.addPhoto(order, 0, JPEG), { ok: false, error: "too-many" });
  assert.deepEqual(orders.customerView(orders.get(order.id)).photos, [8, 0]);

  // Nothing can be approved or produced before there is a script.
  assert.equal(orders.approve(order, 1).error, "nothing-to-approve");
  assert.equal(orders.setState(order, { state: "production" }).error, "not-approved");
  assert.equal(orders.addScript(order, { text: "short" }).error, "text");
  orders.addScript(order, { text: "Beat 1: the padel court. Beat 2: the lost keys. Beat 3: the doors." });
  assert.equal(order.state, "script-review");

  // A change sends it back; a new version needs a new approval, and an old page cannot approve it.
  assert.equal(orders.requestChange(order, 1, "Make the keys joke bigger").ok, true);
  assert.equal(order.state, "changes-requested");
  orders.addScript(order, { text: "Beat 1: the padel court. Beat 2: the keys, again and again. Beat 3: the doors.", note: "Bigger keys joke." });
  assert.equal(orders.approve(order, 1).error, "stale");
  assert.equal(orders.approve(order, 2).ok, true);
  assert.deepEqual([order.state, order.approval.version], ["approved", 2]);

  // Delivery needs a real https link; the customer sees it only once delivered.
  assert.equal(orders.setState(order, { state: "production" }).ok, true);
  assert.equal(orders.customerView(order).delivery, null);
  assert.equal(orders.setState(order, { state: "delivered", link: "javascript:alert(1)" }).error, "link");
  assert.equal(orders.setState(order, { state: "delivered", link: "https://example.com/film.mp4", cue: "Open the doors on the last drum hit." }).ok, true);
  const seen = orders.customerView(orders.get(order.id));
  assert.equal(seen.delivery.link, "https://example.com/film.mp4");
  assert.equal(seen.token, undefined);
  assert.equal(seen.contact, undefined);
  assert.equal(orders.list().length, 1);
});

test("over the wire: a customer reaches only their own order, the studio needs its code", async () => {
  const { server } = require("../server");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (route, init = {}) => { const response = await fetch(`${base}${route}`, init); const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; } return { status: response.status, data, cookie: (response.headers.getSetCookie()[0] || "").split(";")[0] }; };
  const post = (route, body, cookie = "") => call(route, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
  try {
    assert.match((await call("/")).data, /Walk in like/);
    assert.match((await call("/demo/")).data, /Your entrance/);
    assert.equal((await call("/..%2forders.js")).status, 404);
    assert.equal((await post("/api/orders", { people: [] })).status, 400);
    const mine = (await post("/api/orders", good())).data;
    const other = (await post("/api/orders", good())).data;
    assert.equal((await call(`/api/orders/${mine.id}?t=${other.token}`)).status, 404);
    assert.equal((await call(`/api/orders/${mine.id}?t=${mine.token}`)).data.people[1].name, "Μάρκος");
    assert.equal((await call(`/api/orders/${mine.id}/photos?t=${mine.token}&person=1`, { method: "PUT", body: JPEG })).status, 201);
    assert.equal((await call(`/api/orders/${mine.id}/photos?t=${mine.token}&person=1`, { method: "PUT", body: Buffer.from("not a photo") })).status, 400);

    assert.equal((await call("/api/studio/orders")).status, 401);
    assert.equal((await post("/api/studio/enter", { code: "guess" })).status, 403);
    const cookie = (await post("/api/studio/enter", { code: "studio-for-tests" })).cookie;
    const list = await call("/api/studio/orders", { headers: { cookie } });
    assert.equal(list.data.orders.some((order) => order.id === mine.id && order.photos === 1), true);
    const sent = await post(`/api/studio/orders/${mine.id}/script`, { text: "Beat 1, beat 2, beat 3: the doors open." }, cookie);
    assert.equal(sent.data.state, "script-review");
    assert.equal(sent.data.token, undefined);
    assert.equal((await post(`/api/orders/${mine.id}/approve?t=${mine.token}`, { version: 1 })).data.state, "approved");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
