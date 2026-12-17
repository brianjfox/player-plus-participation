# Player+ Creator's App and Viewing Experience: Build Plan

Derived from `docs/` on 16 December 2026: PRD v1.0, the 12-slide proposal deck with speaker notes (PPTX as saved at 23:26), the 13-screen mobile prototype, the design assets (15 mobile screens, Reviewer and Director desktop mockups, two architecture diagrams). The two MP4s were not inspected; by duration and title they are the 40-second concept film from PRD Appendix A (P14), which is a creative reference and not a build input.

Stack choices, sequencing and defaults below are recommendations. Anything marked **Assumed** is a default I picked so that work can start; each maps to an open item in the PRD's "Decisions still needed".

## 1. What we are building

| Surface | Scope for the pilot |
| --- | --- |
| Mobile app (iOS, Android) | Event access and consent, capture, preview, on-device frame check, resumable upload, My clips, Watch, My replay (Cameras, Performers, Crowd view), a clearly labeled simulated custom-cut quote, Library, Profile |
| Desktop web | Same identity. Workspaces: My events, My clips, Review, Director, Editor, Watch, Profile. Operator console for event configuration and the operations dashboard |
| Server | Identity and access, member upload, human review, professional ingest and clearance, alignment, production (feeds and editions), replay, notifications, media workers, authorized stream delivery |

**Out of scope for the first release** (PRD "Product boundaries"): comments and DMs, creator payouts, file imports, ticketing replacement, syndication of member footage, native desktop apps, face search in crowd footage, Producer privileges, public sharing of private cuts. TV playback is described in the PRD but absent from both architecture diagrams; treat it as post-pilot.

**Pilot shape, from the deck (slides 11 and 12).** Before the show: rights agreed for phone recording, replay and crowd footage. During: the official stream stays live while two Directors test delayed feeds privately with crew footage and approved fan clips. After: both cuts are released, fans choose a camera or browse Crowd view, and interest in paid assistance is tested with a simulated quote before any payment exists. The three questions the pilot must answer are repeat viewing against a comparable release, quote acceptance against review and analysis cost, and whether unapproved footage stays off screen and a shot can be removed everywhere without touching the official feed. The plan's analytics and test gates are built around those three.

**Status of this plan.** The deck's requested decision is approval of pilot planning plus a named lead who returns with a rights-cleared event, a staffing plan and a spending limit. This document supplies the engineering scope for that costed proposal; it has no effort or cost figures yet because team size and rates are unknown (question 7 below).

**Organizing principle.** The PRD's "first demonstration" is the walking skeleton: one shot goes from a phone through human review to two destinations (a Director feed and a bass-player replay), and withdrawing it updates both while the official program keeps playing. Milestone 1 builds that path thinly end to end. Later milestones widen it.

## 2. Things to settle before or during Milestone 0

These change the design, so they come first. Defaults are what the plan assumes if nobody decides otherwise.

| # | Question | Why it matters | Assumed default |
| --- | --- | --- | --- |
| 1 | What does the existing Player+ platform expose for sign-in, tickets, replay windows and official-program playback? | The PRD requires engineering to verify this. It decides whether we integrate or stand in. | Build behind an `AccessProvider` interface with a local stub; swap in the real integration when known |
| 2 | Can production deliver four isolated camera feeds live, or only files after the show? Is program audio available as a separate track with timecode? | Decides whether live directing has crew angles at all, and how alignment is anchored | Files after the show for rehearsal; live isolated feeds for the concert pilot; separate program audio in both |
| 3 | Clip limits and the on-device check (frame count, model, criteria) | P03 leaves the criteria open | 60 s max clip, 5 sampled frames, pluggable checker shipping with a basic quality gate (black, blur, exposure) |
| 4 | Whole-clip or partial approval | Partial approval adds in/out marking and segment-level enforcement | Whole clip only, per the PRD's "simplest pilot" |
| 5 | Retention and withdrawal-after-publication rules | Needed before accepting any pilot footage | Implement mechanisms now, periods configurable per event |
| 6 | Hosting and vendor constraints (cloud, payments provider, push and email providers) | Affects storage, CDN and transcoding choices | AWS-style primitives; Stripe for the later paid experiment |
| 7 | Team size and target pilot date | No schedule is possible without them | Milestones are sized relative to each other, not dated |
| 8 | How should sync be judged for phones far from the speakers? Sound takes 2.9 ms per metre, so a phone 34 m back is 100 ms out before any alignment error (Spike B, finding 5) | The PRD's 100 ms target cannot be met for distant seats by audio alignment alone | Correct using the seat section where known; otherwise accept picture leading sound |

### What the public Player+ site already tells us

Read from playerplus.com/platform and /help on 16 December 2026. These are public statements, to be confirmed with the platform team.

| Fact | Consequence for this build |
| --- | --- |
| The platform runs on AWS | Confirms the default in question 6 |
| Streams carry studio-grade DRM, compliance-checked by studios and labels | Per-viewer playlists that switch between sources must work with encrypted segments and licence delivery. Spike A has to be run with DRM on, and the platform's packaging and key setup is a discovery item |
| Phones and tablets watch in the mobile browser at watchplayerplus.com; native apps exist only for TVs (Samsung, LG, Fire TV, Netgem boxes) | The Creator's App would be the first native phone app. In-app playback is new work, not a reuse of an existing player |
| One Player+ account with email verification across all screens | The identity to integrate with exists; the interface to it is unknown |
| Viewing windows vary by event: live only, a single scheduled replay, or a period such as 48 hours from first play | The replay gate must take its window from the ticket, as the resolver already does. The pilot event needs a multi-day window or repeat viewing cannot be measured |
| Sales can be limited by territory | Access checks carry territory through from the ticket |
| Official live streams are low latency | Director feeds run at least 90 seconds behind the official stream, and viewers must be told before jumping between them |

## 3. Architecture

The server follows the docs' component diagram. One deployable API (a modular monolith) plus separate media workers is enough for one concert; the module boundaries match the diagram so they can be split later.

| Layer | Recommendation | Notes |
| --- | --- | --- |
| Mobile | React Native with native modules for camera, on-device inference and background upload | The diagram calls for a "shared interface with native camera access". The capture, check and upload modules are native; everything else is shared |
| Web | React and TypeScript single-page app, one shell with permission-driven workspaces | Design tokens come straight from the prototype CSS (dark theme, Inter, Lucide icons) |
| API | TypeScript service, REST plus a WebSocket channel for status, queue and clock updates | Shared types with both clients |
| Data | PostgreSQL | Range types and exclusion constraints suit interval data |
| Media storage | Private object storage; originals, proxies and stream segments in separate prefixes | No public URLs anywhere |
| Jobs and events | Job queue plus a transactional outbox | Every job and outbound effect carries an idempotency key |
| Media workers | FFmpeg-based: probe, proxy, transcode to half-second-segment streams, waveform cross-correlation alignment, thumbnails | Indexing workers added in Milestone 7 |
| Delivery | HLS. A playlist service builds per-viewer playlists and short-lived signed segment URLs behind a CDN | The official program is served by a path that has no dependency on any of the new services |

### Five design decisions that carry most of the requirements

1. **One event clock.** Every time in the system is milliseconds on the event timeline. Clips store an offset, drift and alignment confidence. Feeds, editions and replays are edit lists of `(source, event in, event out)` with a mapping from output time back to event time. That mapping is what makes intermission removal, repeated solos, cross-device resume and "back to performance" work.

2. **One availability resolver.** A single function answers "which intervals of which sources may this viewer use for this purpose right now?" It combines human approval, production clearance, alignment status, permitted use (live, replay, Director only), withdrawals, ticket and replay window. The Director queue, thumbnails, previews, transitions, playlists, coverage strips and saved cuts all call it and nothing else reads media references directly. This is how A05, A12 and A16 are guaranteed rather than hoped for.

3. **Outputs are playlists, not renders.** A Director feed, an edition and a private replay are each an edit list that the playlist service turns into a stream from per-source segments, with program audio as a separate continuous rendition. Nothing is rendered per viewer. Withdrawal becomes: revoke in the resolver, regenerate playlists, purge the CDN, let short-lived URLs expire.
   - Interactive camera choice is the exception. Spike A measured a boundary switch at 1.1 to 1.5 s, over the one-second target, so the replay chooser uses a client-side player: programme audio as the master clock, the visible cameras playing as low-resolution previews, an instant switch to the enlarged preview, and full quality at the next boundary. Playing back a saved replay still uses a server-built playlist.
   - Consequence: live cuts land on segment boundaries. With one-second aligned segments that is acceptable for a private live test. Frame-accurate cuts and dissolves in recorded editions need a render at the cut points; that is a Milestone 4 item.

4. **Delayed live is a switch log.** The Director's "take" and "queue" actions write timestamped decisions against the event clock. A stitcher running 90 seconds (configurable) behind the venue assembles the outgoing playlist, rechecks availability at each switch, and falls back to the named source, then the holding screen. The browser only shows low-resolution previews, so no real-time video mixing happens in the client. If the Director disconnects, the stitcher keeps executing valid queued decisions.

5. **Three separate permission inputs, checked on every action.** Badge grants (earned trust), event assignments (where it applies) and viewing access (ticket). No permission is cached in a session token beyond a short lifetime, which is what A13 needs. Self-review exclusion is enforced in the claim query, not the interface.

Two further rules apply everywhere: the on-device check is a filter and never a security boundary (the server records the result against the clip's content hash, and the human decision is the gate); and every create-type request (submission, release alert, charge) is idempotent on a client-supplied key.

### Data model

Tables follow the PRD's record list: `event`, `access_policy`, `member`, `badge_grant`, `event_assignment`, `source`, `camera_session`, `clip`, `clip_version`, `screening_result`, `upload_session`, `review_assignment`, `review_decision`, `clearance_interval`, `approved_interval`, `alignment`, `subject`, `index_entry`, `feed`, `edition`, `edition_revision`, `switch_log`, `replay`, `replay_revision`, `bookmark`, `follow`, `release`, `notification_delivery`, `quote`, `order`, `withdrawal`, `report`, `audit_log`. Decisions, grants and revisions are append-only with policy version and actor.

### Repository layout

```
apps/mobile      React Native app and native capture, check, upload modules
apps/web         Desktop workspaces and operator console
services/api     Modules: identity, events, upload, review, production, replay, notify, billing
services/media   Workers: probe, proxy, transcode, align, thumbnails, index
services/playlist  Authorized playlist and segment signing
packages/timeline  Event clock, interval maths, edit lists (shared by all of the above)
packages/ui      Design tokens and components from the prototype
packages/contracts  API types
infra/           Environments, storage, CDN, queues
tests/acceptance   A01 to A16 as automated scenarios
```

`packages/timeline` is pure logic and gets property-based tests; most of the product's correctness risk lives there.

## 4. Milestones

Sizes are relative (S, M, L). Each milestone ends with named acceptance tests from the PRD passing in an automated suite against a seeded "Static Bloom" test event built from a recorded song with four angles.

### M0. Foundations and risk spikes (M)

- Discovery with the Player+ platform team on items 1 and 2 above.
- Repo, CI, environments, seeded test event, design tokens and base components.
- **Spike A, angle switching.** Prove the camera-response target (95th percentile under one second to first frame, audio uninterrupted) on iOS, Android and desktop browsers. Compare client-side video rendition switching against server playlist swaps. This is the largest technical unknown and decides the player design.
- **Spike B, alignment.** Align phone clips recorded in a loud venue against program audio; measure against the 100 ms target and define the confidence threshold below which a clip goes to manual correction.
- **Spike C, capture and upload.** Background, resumable uploads on both mobile platforms under poor connectivity; confirm what happens when the app is suspended.

Exit: written results for the three spikes and a confirmed integration approach.

**Status at 17 December 2026**

| Item | State |
| --- | --- |
| Repo, CI workflow, workspace | Done. Git initialised, nothing committed. CI runs typecheck and tests |
| `packages/timeline`, `packages/availability` | Done ahead of M1, with 35 unit and property tests covering the logic behind A05, A10, A12, A15 and A16 |
| Seeded test event | Data fixture done (`packages/fixtures`). No media yet; needs a recorded multi-angle song |
| Design tokens and base components | Done. Tokens in `packages/ui`; buttons, pills, source labels, clip states, progress, coverage strip and event clocks in `apps/web`, shown on a gallery page driven by the shared packages. Covers what the mobile prototype and two desktop mockups define |
| Spike B, alignment | Method chosen and working on synthetic audio; results and open questions in `spikes/alignment/README.md`. Needs a real venue recording to close |
| Spike A, angle switching | Desktop Chrome half done; results in `spikes/switching/README.md`. Showing an already-playing preview and upgrading at the next boundary is the only approach that met the target. Still needs phones, Safari and DRM details from the platform team |
| Spike C, capture and upload | Server half done ahead of M2: resumable, idempotent upload in `services/api` with tests for the logic behind A01, A02 and A03, holding state in memory. The phone half (background transfer when the app is suspended) is not started; it needs Xcode, the Android SDK and physical phones |
| Platform discovery | Public facts recorded in section 2. The meeting itself is outstanding |
| Environments | Local done: `npm run env:up` starts Postgres 18 and S3-compatible storage in Docker. Hosted environments not started; they depend on question 6 |

### Prototype (built December 2026, ahead of M1)

A working end-to-end slice for demonstration: an iPhone app, a web app and one API server. It covers accounts, events, capture, resumable upload, human review, and server settings (general, SMTP, inference providers). See the README for how to run it.

It takes shortcuts that M1 and M2 replace:

| Prototype | Plan |
| --- | --- |
| SQLite and footage on local disk | Postgres and object storage (the upload module already takes pluggable stores) |
| iPhone app runs in Expo Go | A signed build; capture may need native camera control for locked exposure and landscape |
| No on-device frame check; clips arrive marked "no phone check" unless sent by a Cameraperson | The on-device check (decision P04), then `requireDeviceCheck` turned on |
| Optional server-side screening by a chosen model, as notes for Reviewers | Unchanged in spirit: it never decides; whether to keep it is a product question |
| One review step: approve, reject, hold | Second reviewer, audit views, time-coded restrictions |
| No email verification; no alignment; approved clips are only listed and played under Watch | Verification with the Player+ account; alignment (Spike B); Director queue and replays |
| Plain HTTP on the local network | TLS everywhere |

### M1. Walking skeleton (L)

Thin versions of every stage: sign in, a hard-coded event, record on the phone, upload, one Reviewer approves on the web, alignment runs, a Director adds the clip to a recorded feed, a viewer selects it in replay, an operator withdraws it.

- `timeline` package, availability resolver, playlist service, media pipeline for member clips and pre-loaded crew files.
- Official program playback on its independent path.

Exit: the first demonstration runs end to end; the isolation test (review and replay services stopped, official program still plays) passes.

### M2. Capture and review, complete (L)

- Mobile: event access and consent against a terms version, recording interface, preview, sampled-frame check with seeded sampling for tests, upload queue, every My clips state from the PRD table, withdrawal.
- Badges and assignments, with pilot members designated by an operator. Cameraperson path skips only the device check and is labeled through review.
- Review desk per the mockup: claim with expiry, approve, reject and escalate with required reasons, release, live deadline countdown, second-reviewer escalation, stale-action refresh.
- My clips on desktop with the same status.

Exit: A01, A02, A03, A04, A05, A13.

### M3. Replay and crowd view (L)

- Watch page with experience chooser and "Preparing cameras".
- Cameras tab: synchronized previews, coverage strips, gap handling, jump to next shot, all-sources list.
- Performers tab driven by a first index built from each crew source's registered subject plus a staff tagging tool. Both gap modes with correct durations and deduplicated coverage. In "keep the whole concert" mode the viewer picks the fallback from the permitted ones (the deck shows "Show full stage"; the prototype shows the official program).
- Crowd view: cleared reverse-shot intervals, frame stepping, venue reference, private bookmarks, report at frame, back to performance.
- Saved private replays with revisions, access recheck, cross-device resume, repair after withdrawal.
- Professional ingest and clearance console, including late-arriving local recordings.

Exit: A09, A10, A15, A16, and the file-based half of A14.

### M4. Directors, Editors and following (L)

- Production setup: named feed, brief, fallback, audio confirmation.
- Director queue and recorded-edition timeline; Editor workspace with revisions, parent versions, conflict preservation, notes; Director-only publish with pre-release checks.
- Render path for frame-accurate cuts and transitions.
- Director profiles, follow, Following in Library, in-app alerts, opt-in push and email, exactly one alert per release per channel.
- Withdrawal propagation across drafts, published editions and saved cuts with repair choices.

Exit: A06, A08, A12 (recorded parts). **This completes the PRD's Rehearsal stage**: run it on the recorded song with real Reviewers, two Directors and an Editor.

### M5. Delayed live directing, private (L)

- Live ingest of isolated crew feeds onto the event clock.
- Director live view per the mockup: venue clock, program clock, delay, Preview and On air panes, queue at event time, take, cancel, fallback selector.
- Stitcher with availability recheck, fallback and holding screen; as-aired log preserved; recorded edition starts from a copy.
- Reviewer capacity view and the operations dashboard; pause contributions or a single feed.

Exit: A07, live half of A14, live half of A12, Director-disconnect test, measured capture-to-queue latency at the 95th percentile used to set the delay.

### M6. Pilot hardening (M)

- Load rehearsal at expected peak submissions per minute; reliability tests (interrupted transfers, repeated publish requests).
- Accessibility pass: keyboard and screen reader on desktop, labeled touch targets, state never conveyed by color alone, caption alignment through switches.
- Analytics for every measure in the PRD's "What to measure", including the repeat viewing rate definition and a comparison group agreed before recruitment.
- Simulated custom-cut quote per the prototype's Custom cut screen: editable request, illustrative coverage and price, labeled as a simulation, no analysis run and no payment taken. Records quotes shown, accepted, edited and declined, with manual camera choice always offered alongside.
- Retention jobs, reporting queue, app store submission, runbooks and pause switches.

Exit: all five rehearsal targets met or renegotiated; go or no-go for the concert pilot.

### M7. After the pilot (each needs its own decision)

- Public delayed Director feeds.
- Assisted replay: automated performer indexing, natural-language requests translated to editable choices, real quotes from measured analysis cost, then payments with hold on accept and capture on delivery (A11).
- Badge progression from measured evidence, with appeals.
- TV playback; browser benchmarks that decide whether a native desktop client is justified.

## 5. Acceptance test coverage

| Milestone | Tests |
| --- | --- |
| M1 | First demonstration, isolation |
| M2 | A01, A02, A03, A04, A05, A13 |
| M3 | A09, A10, A14 (files), A15, A16 |
| M4 | A06, A08, A12 (recorded) |
| M5 | A07, A12 (live), A14 (live) |
| M6 | A11, simulated parts only (decline, expiry, manual choice still available) |
| M7 | A11 in full |

Every acceptance test is automated at the API level; the ones with a visible outcome (A01, A05, A09, A12, A16) also get an end-to-end run through the clients.

## 6. Main risks

| Risk | Mitigation |
| --- | --- |
| Angle switching misses the one-second target on phones | Desktop result is good with previews (about 30 ms worst case). Phones limit simultaneous decoders and DRM is untested; fall back to fewer previews or one composite preview stream |
| Phone audio in a loud room does not align reliably | Spike B; manual correction tool for staff; uncertain clips held from synchronized playback |
| Existing platform cannot expose tickets or playback for integration | `AccessProvider` stub lets the pilot run with invited accounts |
| Restricted footage leaks through a cache or thumbnail | Single resolver, signed short-lived URLs, purge on withdrawal, automated leak test in CI |
| Review cannot keep pace live | Capacity formula from the PRD on the dashboard; live directing stays private in the pilot; late clips go to the recorded edition |
| Design gaps | Mockups exist for mobile, Reviewer and Director only. Editor, desktop Watch, Profile, operator console and dashboard need design before M3 and M4 |

## 7. First two weeks

1. Meet the platform and production teams on questions 1 and 2.
2. Stand up the repo, CI and the seeded test event from a recorded multi-angle song.
3. Run spikes A, B and C in parallel.
4. Write `packages/timeline` and the availability resolver with tests, since everything else depends on them.
5. Commission the missing desktop designs.
