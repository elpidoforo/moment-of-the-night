# The change desk

A chat that floats over every page of the site. Someone you trust writes what to change in plain words; Claude
rewrites the site's pages on a draft; the draft is shown under `/preview/`; it goes live only when the owner
approves it.

## Who sees it

Nobody, until the site is opened once with `?desk=1` at the end of the address (for example
`https://…/?desk=1`). That phone or computer then shows the chat button on every page; `?desk=0` hides it again.
Customers who open the site normally never see it.

## What it can change

Only the site's own text pages: `.html`, `.css`, `.js`, `.json`, `.svg` and `.txt` files under `web/`. It cannot
touch the server, the chat itself, the briefs, pictures or video, and it cannot see any key.

## Switching it on (Railway → the `web` service → Variables)

| Variable | What to put |
| --- | --- |
| `ANTHROPIC_API_KEY` | A Claude API key (console.anthropic.com). Each request spends a little API credit. |
| `GITHUB_TOKEN` | A fine-grained GitHub token for this one repository, with "Contents: Read and write". |
| `CHAT_INVITE_CODE` | A code you make up and give to the people who may ask for changes. |
| `CHAT_APPROVE_CODE` | A different code, for you only: it makes a draft live or discards it. |

Optional: `CLAUDE_MODEL` (default `claude-sonnet-5-5`), `CHAT_MAX_PER_HOUR` (default 20 requests an hour).

Until all four are set, the chat says it is not connected and does nothing.

## How a change travels

1. The request goes to Claude with tools to list, read and rewrite the pages (`chat/agent.js`).
2. The changed files are committed to the `draft` branch on GitHub (`chat/github.js`). The live site is untouched.
3. `/preview/` shows the site with the draft's pages (only to browsers that gave the invite code).
4. "Make it live" with the owner's code merges `draft` into `main`; Railway deploys `main` by itself in a minute or
   two. "Discard" deletes the draft.

One request is handled at a time. Every change is a commit on GitHub, so nothing is lost and anything can be undone.

## Tests

`npm test` runs the whole path with a pretend Claude and a pretend GitHub (no network, no keys).
