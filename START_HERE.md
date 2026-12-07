# The Moment of the Night

Open `app/index.html` for the local interactive demo. The MP4 plays from the included assets folder. Keep the extracted folder together. The demo also works over HTTP. No API key or package install is needed.

## Give this project to Claude

1. Extract the ZIP. On an iPhone, tap the ZIP in Files, then open the extracted folder.
2. For a regular Claude chat, attach `START_IN_CLAUDE.txt` and send: “Build the first working version using the attached brief.” That single text file includes the build instructions, research findings, product and engineering specs, and starter source. The supplied video and poster live under `app/assets/`.
3. For Claude Code, open the full extracted folder as the project and give it `CLAUDE_BUILD_PROMPT.txt`. Claude Code can work with the bundled source, tests and media directly.
4. Ask for the working app, setup instructions and exact test results after each milestone. Keep third-party credentials in the hosting environment.

## What to open

| File | Purpose |
| --- | --- |
| START_IN_CLAUDE.txt | One-file handoff for a chat attachment. |
| CLAUDE_BUILD_PROMPT.txt | Copy-ready build request with scope, decision priorities and completion criteria. |
| CLAUDE.md | Working conventions for a coding agent opening this folder. |
| app/index.html | Local customer demo with two formats, optional reference preview, storyboard approval and exports. |
| brief/Product_and_acceptance.md | Buyers, pilot offers, first-release flows, copy direction, success criteria and deferred scope. |
| brief/Engineering.md | Data relationships, roles, job transitions, API contracts, billing, delivery and production checks. |
| brief/Original_Concept.docx and brief/Original_Concept.txt | Supplied founder document and its searchable paragraph text. |
| research/Competitor_Research.pdf | Five-page international benchmark and eight-pillar evaluation. |
| research/Benchmarks.csv | Filterable launch-relevant offers, examples, original prices and source links. |
| tests/ | Domain tests and an optional real-browser smoke test. |
| tools/make_sample.py | Rebuilds the supplied illustrative excerpt, poster and original score. |

## Run locally

For reliable playback and saved drafts across sessions, from the project root run:

    python3 -m http.server 8080 --bind 127.0.0.1 --directory app

Open http://127.0.0.1:8080. To test the model, run:

    node --test tests/model.test.cjs

The optional browser test uses Python Playwright and a Chromium executable. See its header for setup. It starts its own local web server and creates temporary test data.

## Starter boundaries

Everything in the demo runs in the browser. Save draft opts text into browser storage on the current device. “Forget saved draft” removes that copy. Photos stay in memory and are excluded from the JSON export. Storyboards are deterministic, using the organizer’s wording. Only the supplied fictional excerpt is a playable movie. The demo does not take bookings, collect payment, upload data, or render custom films. The build documents specify these production integrations.

Pilot defaults in the demo are €199 for The Entrance and €79 for The Toast. €299 is the alternate wedding price to evaluate with a comparable cohort. These are test prices. The original concept and the contemporary research are preserved separately.

## Verification at packaging

All four domain tests passed. The sample MP4 decoded with both video and audio. All local asset links, fragment links, named DOM bindings and form labels were checked. A desktop/mobile browser test is included. It could not run on this build host because the Chromium executable was unavailable. Run it in a browser-enabled environment for end-to-end UI verification.
