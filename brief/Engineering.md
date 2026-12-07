# Engineering handoff

## What runs now

The starter is plain HTML, CSS and browser JavaScript. Open app/index.html or serve app/ locally. model.js normalizes input and produces a versioned local JSON brief. studio.js handles UI, optional text-only local drafts, photo previews, storyboard approval, export and print. Store no production secrets or real orders in this frontend. Its local approval flag demonstrates the interaction. The production server must verify identity, permissions and approval state independently.

## Recommended first vertical slice

An authenticated buyer creates an order. Cast members grant permission, references enter private storage, and a producer writes the outline and attaches a still. The buyer approves a version. A test payment moves the job into production. The producer uploads a short MP4. The buyer approves the final cut. The venue opens a narrowly scoped delivery page and checks its download before the reception. An operator can finish this whole flow by hand while external AI providers are disabled.

## Data and ownership

| Entity | Essential fields and invariants |
| --- | --- |
| User, membership | Authentication subject, verified email, role. Roles: buyer, assigned producer, administrator. A venue link is a scoped capability. |
| Project/order | Stable order ID, owner ID, occasion, time zone, event time, language, scope, deadline and current state. Keep price and payment status separate from creative status. |
| Cast and permission | Order ID, adult subject, role, display name, permission scope and timestamp, withdrawal timestamp, reference to records. Require asset usage within the current grant. |
| Asset | Parent order and cast ID, private object key, content type, byte size, purpose, processing status, expiry/deletion policy. Keep raw references separate from delivery files. |
| CreativeVersion | Order ID, monotonically increasing version, story beats and timing, cast references, optional still assets, soundtrack plan, venue cue, producer author. |
| Approval | Actor, exact version and asset IDs, approval type, timestamp, change request reason. Preserve an audit entry when a new version supersedes the old. |
| Quote and payment | Currency and integer minor units, net/tax/gross, deposit and balance, cohort identifier, validity period, provider references, immutable ledger events. |
| ProductionJob | Order and creative version, operation, dedupe key, attempt, provider task ID, outcome, actual spend and minutes. Associate finished outputs only with the approved version. |
| Delivery | Final asset ID and version, applied QA checks, delivery state, grant scopes, access expiry and revocation time. |
| Partner credit | Referral code, order ID, attribution policy and paid booking. One attribution per order. |

## Service contracts

Suggested endpoint names describe required behavior. Use the host project's conventions for URLs and authentication.

| Operation | What the server must do |
| --- | --- |
| Create or update draft | Validate order ownership, occasion, date and text limits. Optimistically version updates to prevent one editor overwriting a newer draft. |
| Request reference upload | Verify order membership, limits and permission. Issue a short-lived upload grant for one private object. Validate file contents after upload, normalize the image, remove unnecessary metadata, and reject unsupported files. |
| Generate or attach storyboard | Allow producer or authorized worker only. Set a budget and timeout. Human review is required before the version goes to the buyer. |
| Approve or request changes | Bind action to exact order and version. A stale browser sees a conflict and loads the latest version. Keep a named organizer for editorial approval. |
| Accept quote and create checkout | Compute money on server. Create a unique checkout per accepted quote and amount. Keep expired quotes out of payment flows. Local test adapter must be plainly labeled. |
| Receive payment callback | Verify using current provider guidance, deduplicate provider event IDs and enforce legal state transitions in a transaction. Reconcile duplicate or out-of-order events against the same quote. |
| Queue render | Require current approval, valid permissions and any required deposit. Enforce one active equivalent job. Retry safely with capped attempts and a new operator decision at the budget ceiling. |
| Attach or release final MP4 | Review dimensions, codec/playability, duration, audio, cue and naming. Require intact rights/approval plus the applicable payment policy. Associate grants with the exact released version. |
| Download or revoke | Use short-lived links and least-privilege scopes. A revoked grant stops future server access. Tell the buyer that an already downloaded file cannot be remotely erased. Record explicit promotional permission separately. |

## Order states

Creative path: draft → awaiting permissions → story/still review → approved → production → cut review → ready for release → delivered. Changes return the item to an earlier review stage. Canceled projects stop queued work. Pause production when permission is withdrawn and review any affected delivered grants. Expired venue links can be reissued by the buyer or assigned producer.

Payment path: unquoted → quote issued → deposit pending → deposit received → balance pending if applicable → paid. Use failed, expired, refunded and canceled outcomes in the payment ledger. A return from a checkout page is never proof of payment. Keep a simple test configuration for full payment if the operator prefers a single installment.

## Provider boundaries and files

Model the story writer, still generator, video provider, payment provider, storage and message sender as explicit adapters. Start with a manual producer adapter and deterministic fictional fixtures. For unknown SDK versions use the selected providers' current official docs when implementing. Report missing credentials in setup and integration status. Store secrets only on the server. No real email, billing, paid generations or public publishing by default.

UTF-8 for names and subtitles. Keep a widescreen H.264/AAC MP4 that plays offline and a PDF or printable HTML cue sheet. Let a DJ access only those two assets. Keep a manual fallback if the venue’s sound system requires a different level, resolution or file. Make approval state visible in the export. A storyboard draft must never look like a delivered final clip.

## Pilot telemetry

Suggested events: sample_played, brief_started, brief_completed, quote_issued, deposit_received, approval_requested, approval_received, revision_requested, production_started, cut_delivered, venue_file_downloaded and partner_repeat_booking. Store anonymous counts or internal IDs, elapsed time, declared product, cohort and source. No free-text fields, photographs, email addresses, private URLs or credentials in analytics.

## Before taking real orders

Exercise two isolated customer accounts, both occasions and film languages, expiry/revocation, file validation, approval conflicts, duplicate payment callbacks, provider failures, withdrawals and final downloads. Test a full manual path with no external AI service. Record actual limitations. Confirm the business's music permissions, refund terms, local payment/tax configuration and retention policy before turning on live operations.
