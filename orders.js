// The orders of the first customers, kept as files: one JSON file an order and its photographs beside it, in
// DATA_DIR (a Railway volume, so they survive a new deployment). No database yet: the pilot is a handful of
// orders made by hand by a producer. Each order has a private link (its id and a token) for the customer; the
// studio page reads them all with the studio code (server.js).
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const DATA = () => process.env.DATA_DIR || path.join(__dirname, "data");
const orderFile = (id) => path.join(DATA(), "orders", `${id}.json`);
const photoDir = (id) => path.join(DATA(), "photos", id);
const ID = /^[a-f0-9]{12}$/;

/** The steps an order goes through, in order. */
const STATES = ["received", "script-review", "changes-requested", "approved", "production", "delivered"];
const STYLES = ["romantic", "comedy", "adventure", "spy", "fantasy", "surprise"];
const MAX_PHOTOS_EACH = 8;
const MAX_PHOTO = 12 * 1024 * 1024;

const text = (value, max) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const long = (value, max) => (typeof value === "string" ? value.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max) : "");

/** Checks what the customer sent and gives back a clean order, or the names of the fields that are wrong. */
function cleanOrder(input) {
  const errors = [];
  const people = [0, 1].map((at) => ({ name: text(input?.people?.[at]?.name, 60), say: text(input?.people?.[at]?.say, 80) }));
  people.forEach((person, at) => { if (person.name.length < 2) errors.push(`name${at + 1}`); });
  const contact = { name: text(input?.contact?.name, 80), email: text(input?.contact?.email, 120).toLowerCase(), phone: text(input?.contact?.phone, 30), role: ["couple", "family", "planner"].includes(input?.contact?.role) ? input.contact.role : "couple" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact.email)) errors.push("email");
  if (contact.phone && !/^[+\d][\d\s()-]{5,}$/.test(contact.phone)) errors.push("phone");
  const event = { date: /^\d{4}-\d{2}-\d{2}$/.test(input?.event?.date || "") ? input.event.date : "", venue: text(input?.event?.venue, 120), language: input?.event?.language === "el" ? "el" : "en" };
  const story = { began: long(input?.story?.began, 900), detail: long(input?.story?.detail, 900), ending: long(input?.story?.ending, 900), avoid: long(input?.story?.avoid, 400), style: STYLES.includes(input?.story?.style) ? input.story.style : "surprise" };
  for (const field of ["began", "detail", "ending"]) if (story[field].length < 10) errors.push(field);
  // Both people in the film are adults and have agreed to appear: without it nothing is kept.
  if (input?.consent?.adults !== true || input?.consent?.agreed !== true) errors.push("consent");
  return errors.length ? { ok: false, errors } : { ok: true, order: { people, contact, event, story } };
}

function save(order) {
  fs.mkdirSync(path.dirname(orderFile(order.id)), { recursive: true });
  const temporary = `${orderFile(order.id)}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(order, null, 2));
  fs.renameSync(temporary, orderFile(order.id));
  return order;
}
function get(id) {
  if (!ID.test(id || "")) return null;
  try { return JSON.parse(fs.readFileSync(orderFile(id), "utf8")); } catch { return null; }
}
/** The order when the token is its own; null otherwise. */
function getWithToken(id, token) {
  const order = get(id);
  if (!order || typeof token !== "string") return null;
  const [a, b] = [Buffer.from(order.token), Buffer.from(token)];
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? order : null;
}
function list() {
  let names = [];
  try { names = fs.readdirSync(path.join(DATA(), "orders")).filter((name) => name.endsWith(".json")); } catch { /* none yet */ }
  return names.map((name) => get(name.slice(0, -5))).filter(Boolean).sort((a, b) => b.created.localeCompare(a.created));
}

function create(input, now = new Date()) {
  const checked = cleanOrder(input);
  if (!checked.ok) return checked;
  const at = now.toISOString();
  const order = { id: crypto.randomBytes(6).toString("hex"), token: crypto.randomBytes(16).toString("hex"), created: at, state: "received", ...checked.order, consent: { adults: true, agreed: true, at }, photos: [], scripts: [], approval: null, changes: [], delivery: null, log: [{ at, what: "Order received" }] };
  return { ok: true, order: save(order) };
}

/** What kind of picture the bytes are, by their first bytes (never by the name the browser gave). */
function photoKind(bytes) {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: "image/png", ext: "png" };
  if (bytes.length > 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return { type: "image/webp", ext: "webp" };
  if (bytes.length > 12 && bytes.toString("latin1", 4, 8) === "ftyp" && /^(heic|heix|hevc|mif1|msf1)/.test(bytes.toString("latin1", 8, 12))) return { type: "image/heic", ext: "heic" };
  return null;
}
function addPhoto(order, person, bytes, now = new Date()) {
  if (person !== 0 && person !== 1) return { ok: false, error: "person" };
  if (!bytes.length || bytes.length > MAX_PHOTO) return { ok: false, error: "size" };
  const kind = photoKind(bytes);
  if (!kind) return { ok: false, error: "type" };
  if (order.photos.filter((photo) => photo.person === person).length >= MAX_PHOTOS_EACH) return { ok: false, error: "too-many" };
  const file = `${person + 1}-${crypto.randomBytes(5).toString("hex")}.${kind.ext}`;
  fs.mkdirSync(photoDir(order.id), { recursive: true });
  fs.writeFileSync(path.join(photoDir(order.id), file), bytes);
  order.photos.push({ file, person, type: kind.type, size: bytes.length, at: now.toISOString() });
  save(order);
  return { ok: true, file };
}
function photoPath(order, file) {
  const photo = order.photos.find((item) => item.file === file);
  return photo ? { path: path.join(photoDir(order.id), photo.file), type: photo.type } : null;
}

/** The studio sends a script: a new version, which the customer must approve (an earlier approval no longer counts). */
function addScript(order, input, now = new Date()) {
  const body = long(input?.text, 8000);
  if (body.length < 20) return { ok: false, error: "text" };
  const at = now.toISOString();
  const version = order.scripts.length + 1;
  order.scripts.push({ version, text: body, note: long(input?.note, 600), at });
  order.approval = null;
  order.state = "script-review";
  order.log.push({ at, what: `Script version ${version} sent` });
  return { ok: true, order: save(order) };
}
/** The customer approves exactly the version they are looking at; an older page is told there is a newer one. */
function approve(order, version, now = new Date()) {
  const latest = order.scripts.length;
  if (!latest || order.state !== "script-review") return { ok: false, error: "nothing-to-approve" };
  if (Number(version) !== latest) return { ok: false, error: "stale" };
  const at = now.toISOString();
  order.approval = { version: latest, at };
  order.state = "approved";
  order.log.push({ at, what: `Script version ${latest} approved by the customer` });
  return { ok: true, order: save(order) };
}
function requestChange(order, version, words, now = new Date()) {
  const latest = order.scripts.length;
  if (!latest || order.state !== "script-review") return { ok: false, error: "nothing-to-approve" };
  if (Number(version) !== latest) return { ok: false, error: "stale" };
  const body = long(words, 1500);
  if (body.length < 5) return { ok: false, error: "text" };
  const at = now.toISOString();
  order.changes.push({ version: latest, text: body, at });
  order.state = "changes-requested";
  order.log.push({ at, what: `Change asked on version ${latest}` });
  return { ok: true, order: save(order) };
}
/** The studio moves an approved order on: into production, then delivered (with the link to the film and the cue). */
function setState(order, input, now = new Date()) {
  const state = input?.state;
  if (state !== "production" && state !== "delivered") return { ok: false, error: "state" };
  if (!order.approval) return { ok: false, error: "not-approved" };
  const at = now.toISOString();
  if (state === "delivered") {
    const link = text(input?.link, 500);
    if (!/^https:\/\/[^\s]+$/.test(link)) return { ok: false, error: "link" };
    order.delivery = { link, cue: long(input?.cue, 800), note: long(input?.note, 600), at };
  }
  order.state = state;
  order.log.push({ at, what: state === "delivered" ? "Film delivered" : "Production started" });
  return { ok: true, order: save(order) };
}

/** What the customer's own page may see: never the token of another order, never the studio's log. */
function customerView(order) {
  const script = order.scripts[order.scripts.length - 1] || null;
  return { id: order.id, state: order.state, created: order.created, people: order.people, event: order.event, photos: [0, 1].map((person) => order.photos.filter((photo) => photo.person === person).length), script, approval: order.approval, delivery: order.state === "delivered" ? order.delivery : null };
}

module.exports = { STATES, STYLES, MAX_PHOTO, MAX_PHOTOS_EACH, cleanOrder, create, get, getWithToken, list, addPhoto, photoKind, photoPath, addScript, approve, requestChange, setState, customerView };
