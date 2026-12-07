// The change-request chat's hands on GitHub: the site's files as they are on a branch, the draft branch the chat
// writes to, and the merge that makes an approved draft live (Railway deploys main by itself). Uses a token the
// owner puts in Railway (GITHUB_TOKEN: a fine-grained token for this one repository, Contents read and write).

const REPO = process.env.GITHUB_REPO || "elpidoforo/moment-of-the-night";
const MAIN = "main";
const DRAFT = "draft";

async function gh(path, init = {}) {
  const response = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "user-agent": "moment-of-the-night-change-desk", ...(init.body ? { "content-type": "application/json" } : {}), ...(init.headers || {}) },
  });
  return response;
}
const fail = async (what, response) => new Error(`${what}: GitHub answered ${response.status} ${(await response.text().catch(() => "")).slice(0, 160)}`);

/** The newest commit of a branch, or null when there is no such branch. */
async function branchSha(branch) {
  const response = await gh(`/git/ref/heads/${branch}`);
  if (response.status === 404) return null;
  if (!response.ok) throw await fail("Reading the branch", response);
  return (await response.json()).object.sha;
}

/** The branch the chat reads from: the draft when one is open, else what is live. */
async function workingBranch() { return (await branchSha(DRAFT)) ? DRAFT : MAIN; }

async function listFiles(branch) {
  const response = await gh(`/git/trees/${branch}?recursive=1`);
  if (!response.ok) throw await fail("Listing the files", response);
  return ((await response.json()).tree || []).filter((item) => item.type === "blob").map((item) => ({ path: item.path, size: item.size || 0 }));
}

/** A file's text and its blob id on a branch; null when it is not there. */
async function readFile(path, branch) {
  const response = await gh(`/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${branch}`);
  if (response.status === 404) return null;
  if (!response.ok) throw await fail("Reading a file", response);
  const body = await response.json();
  if (Array.isArray(body) || body.type !== "file") return null;
  return { text: Buffer.from(body.content || "", "base64").toString("utf8"), sha: body.sha };
}

/** Puts the changed files on the draft branch (made from main when there is none), one commit a file. */
async function writeDraft(writes, note) {
  if (!(await branchSha(DRAFT))) {
    const from = await branchSha(MAIN);
    const made = await gh("/git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/heads/${DRAFT}`, sha: from }) });
    if (!made.ok && made.status !== 422) throw await fail("Opening the draft", made);
  }
  const changed = [];
  for (const [path, content] of writes) {
    const now = await readFile(path, DRAFT);
    if (now && now.text === content) continue;
    const put = await gh(`/contents/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "PUT", body: JSON.stringify({ message: `Change desk: ${note}`.slice(0, 180), content: Buffer.from(content, "utf8").toString("base64"), branch: DRAFT, ...(now ? { sha: now.sha } : {}) }) });
    if (!put.ok) throw await fail(`Saving ${path}`, put);
    changed.push(path);
  }
  return changed;
}

/** What the draft changes compared with what is live: null when no draft is open. */
async function draftState() {
  if (!(await branchSha(DRAFT))) return null;
  const response = await gh(`/compare/${MAIN}...${DRAFT}`);
  if (!response.ok) throw await fail("Comparing the draft", response);
  const body = await response.json();
  return { files: (body.files || []).map((file) => ({ path: file.filename, status: file.status })), commits: (body.commits || []).length };
}

async function discardDraft() {
  const response = await gh(`/git/refs/heads/${DRAFT}`, { method: "DELETE" });
  if (!response.ok && response.status !== 404 && response.status !== 422) throw await fail("Discarding the draft", response);
}

/** Makes the draft live: merges it into main, then closes it. Returns "merged", "nothing" or "conflict". */
async function approveDraft() {
  if (!(await branchSha(DRAFT))) return "nothing";
  const response = await gh("/merges", { method: "POST", body: JSON.stringify({ base: MAIN, head: DRAFT, commit_message: "Change desk: approved draft goes live" }) });
  if (response.status === 409) return "conflict";
  if (!response.ok && response.status !== 204) throw await fail("Making the draft live", response);
  await discardDraft();
  return response.status === 204 ? "nothing" : "merged";
}

module.exports = { MAIN, DRAFT, REPO, branchSha, workingBranch, listFiles, readFile, writeDraft, draftState, discardDraft, approveDraft };
