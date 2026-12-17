# Player+ Creator’s App and Viewing Experience

**Product requirements document** · Version 1.0 · 16 December 2026 · Draft for product and engineering review

A fan at a concert captures an extraordinary close-up of the bass player. A Reviewer approves the clip. A Director cuts it into a delayed live feed, and an Editor later works it into the concert film. After the show, another fan can choose that camera for a personal replay. They can even find a second approved shot that never made the broadcast.

**The product promise** is that one event can support an official broadcast, several Directors’ interpretations and a personal viewing experience for every member with access. Each uses the same event timeline. Each serves a different audience.

| Surface | Primary job |
| --- | --- |
| Creator’s mobile app | Capture and submit footage at the event. Follow its progress through review. |
| Signed-in desktop web app | Give members one place to review, edit, direct, discover and watch, with tools determined by their privileges. |
| Player+ viewing experience | Watch the official program or a Director’s feed, follow creators and build a personal replay after the event. |
| Optional native desktop apps | Add macOS or Windows software only where verified production needs justify it. |

**How to read this document.** The decision register records the agreed product direction. The remaining sections translate those decisions into proposed, testable behavior. Where a rule goes beyond the register, it is a recommendation for review. Examples, thresholds, prices and launch stages are illustrative. See [Decisions still needed](#decisions-still-needed) for unresolved product and operating questions.

**Recommended first decision.** Select one concert with artist and venue permission. Test whether fans come back to see the show from a different perspective. Rehearse live directing privately, release approved replays first and measure the cost of custom requests before charging.

## Contents

1. [Product decisions](#product-decisions)
2. [Member experience across devices](#member-experience-across-devices)
3. [Membership and progression](#membership-and-progression)
4. [Professional coverage and crowd footage](#professional-coverage-and-crowd-footage)
5. [Capture and human review](#capture-and-human-review)
6. [Directing and editing](#directing-and-editing)
7. [Following and discovery](#following-and-discovery)
8. [Watching and self-curation](#watching-and-self-curation)
9. [Inference and pricing](#inference-and-pricing)
10. [Platform and operational requirements](#platform-and-operational-requirements)
11. [Acceptance scenarios](#acceptance-scenarios)
12. [Pilot and success measures](#pilot-and-success-measures)
13. [Decisions still needed](#decisions-still-needed)
14. [The first demonstration](#the-first-demonstration)
15. [Appendix A. Future film storyboard](#appendix-a-future-film-storyboard)

## Product decisions

| ID | Confirmed direction |
| --- | --- |
| P01 | Provide mobile app capture and a desktop web component with member sign-in. Native macOS and Windows apps are conditional. |
| P02 | Every creator starts as a Participant. Members earn greater responsibility through measurable performance. Reviewer and Cameraperson are separately earned badges that one person can hold together. |
| P03 | Participants submit video recorded in the Creator’s App. Local inference screens a few randomly chosen frames before the video can enter human review. The screening criteria remain open. |
| P04 | Reviewing is an earned privilege. A Cameraperson’s submission goes directly to human review, visibly marked as coming from a Cameraperson. |
| P05 | Passing human review makes a clip eligible for the Director queue. A Director decides which clips belong in a labeled video and controls the look and feel of that experience. |
| P06 | A member who earns Editor status can help Directors shape the available material into a production. |
| P07 | Directors can curate live feeds and recorded experiences. A live production can be refined after the event. |
| P08 | Members can follow Directors and receive notifications when a new feed becomes available. Creator identity and social discovery are part of the viewing experience. |
| P09 | After an event concludes, any member with access to that event can choose among its accepted cameras. A member can concentrate on a particular performer, such as the bass player. |
| P10 | Assisted self-curation may carry an additional fee based on the kind and quantity of inference required. |
| P11 | Producer is a named level of responsibility. Its duties, privileges and qualification criteria have yet to be defined. |
| P12 | Plan for four professional Player+ camera operators per event. Directors and Editors can work with their footage alongside accepted member submissions. Authorized viewers can choose the available professional angles in replay. |
| P13 | Expect some shows to include footage looking out from the stage into the crowd. Where coverage permits, a concertgoer should be able to look for themselves in the audience. |
| P14 | Preserve the creative brief for a future film introducing the venue, the camera positions and the stage view of the crowd. |

### Product boundaries

Player+ already describes a business spanning live production, pay-per-view, premieres, on-demand viewing, syndication and talent representation. The Creator’s App extends that business by adding member footage and editorial choice to the existing professional experience. The [Player+ platform](https://www.playerplus.com/platform), [concert production workflow](https://www.playerplus.com/concert-film-production), [syndication model](https://www.playerplus.com/syndication) and [viewer help](https://www.playerplus.com/help) provide public context. Engineering must verify which source feeds, playback controls and account services are available for integration.

The design preserves an event’s existing ticket, territory, device and replay rules. An event may use a house production, a supplied feed or both. A viewer who simply presses **Play** should continue to get the event’s designated program without having to configure a camera, follow anyone or purchase personalization.

The first release does not require a public social network with comments or direct messages, creator payouts, unrestricted file imports, a replacement ticketing system, a new syndication service or a native desktop editor. Those are separate product decisions.

## Member experience across devices

### Mobile capture

The member opens an eligible event, sees whether recording is available, chooses **Capture**, records a clip, previews it and selects **Submit**. The app shows what happens next and whether the member can leave the screen. A contributor can return to **My clips** to resume an interrupted transfer or see the review result.

Design for a crowded venue, a bright stage, low light in the audience, noise and unreliable connectivity. Put recording state, elapsed time and stop controls in easy reach. Keep the event name visible. Never imply that pressing **Record** puts a member on air.

### Desktop web

A member signs in with the same Player+ identity used on mobile. Their home screen shows available events, followed Directors, saved viewing experiences and a workspace switcher. A member with both Reviewer and Cameraperson badges can move between their own clip history and the review queue without switching accounts.

| Workspace | Member action | Information that must be visible |
| --- | --- | --- |
| My events | Open an event, check access or resume watching | Event state, access window, available feeds, recording eligibility |
| My clips | Track a submission from phone to desktop | Preview, event, submission status, reason or next action, published credits where applicable |
| Review | Claim and assess eligible submissions | Full clip, event, source badge, decision controls and escalation |
| Director | Create a feed, invite Editors and direct the program | Labeled output, approved sources, event clock, preview, current output and fallback |
| Editor | Work on an assigned production | Brief, approved material, sequence, notes and revision history |
| Watch | Choose a feed, follow a Director or create a replay | Event timeline, cameras, coverage, audio, personalization and price where relevant |
| Profile | Manage identity, badges and preferences | Earned privileges, progress, credits, follows and notification settings |

Treat the app as the point of capture for member submissions. An authorized professional feed uses a separate production ingest path.

Show unavailable workspaces as explanations of how to qualify or omit them from navigation. Enforce permissions on every action, including direct links. The desktop app must work without installing software. The first proposed mobile targets are iOS and Android. Supported versions and hardware require validation.

### When native desktop apps would be justified

Start with the browser for all member work. Benchmark representative live directing and editing sessions on macOS and Windows. Record simultaneous preview count, dropped frames, switch delay, precision of seeking, audio routing, sustained load and recovery after network loss. Compare reduced-resolution previews and server-assisted processing before committing to native software.

If a required workflow repeatedly misses agreed targets on supported hardware and a native prototype closes the gap, propose a native client for the affected platform. A native client would share identity, projects, review state, permissions and playback rights with the web app. Each platform needs its own evidence. Native installation must never become a prerequisite for ordinary membership.

## Membership and progression

A badge records earned trust in a specific activity. An event assignment determines where that member can exercise it. Keep these distinct from the ticket or other access that lets a member watch an event.

| Status | What the member can do | Boundary |
| --- | --- | --- |
| Participant | Record and submit in-app video, track its status and build a contribution history | Starts here. Submissions require local screening. |
| Reviewer | Assess other members’ submissions and record decisions | Reviewing alone confers no capture shortcut or editorial control. |
| Cameraperson | Send marked in-app footage directly to human review | The shortcut applies only to local screening. Human review still applies. |
| Editor | Assemble, trim, sequence and propose revisions within an assigned production | The Director decides what goes out. |
| Director | Select clips, define the style, name and publish a feed, and work with Editors | Directing does not grant approval of unreviewed footage. |
| Producer | Reserved for a later definition | No implied right to publish, administer an event, override review or handle revenue. |

A member can watch, follow a Director and curate a personal replay without any earned badge. Earning Reviewer first leaves the Participant submission path unchanged. Earning Cameraperson first leaves review controls unavailable. Holding both enables both activities, subject to the proposed conflict rule below. Do not require every member to pass through a single ordered sequence.

### How advancement could work

The starting recommendation is to measure the work relevant to each badge over a stated period. Show members their own qualifying activity, minimum sample size, progress and the next step. Keep exact thresholds configurable until pilot evidence supports them.

| Badge sought | Candidate evidence | Bias or abuse to guard against |
| --- | --- | --- |
| Reviewer | Practice decisions compared with adjudicated examples, then audited accuracy and overturns | Agreement with a majority alone can reward shared errors. Practice material can qualify candidates without exposing the live queue. |
| Cameraperson | Human acceptance rate, usable footage, timing quality, repeat contributions and editorial use | High volume or one popular event should not outweigh poor quality. |
| Editor | Sample edits, Director acceptance of revisions, delivery reliability and feedback | Offer a supervised sample project so newcomers can demonstrate ability. |
| Director | Evaluated sample productions, editorial quality, reliable execution and audience return after qualification | Follower count alone favors established creators. |
| Producer | Open | Define the role before collecting qualification data. |

Use distinct, finally resolved submissions as the denominator for human acceptance rate. Exclude transport retries, withdrawals before review and unresolved appeals. Count a clip once even when ten Directors reuse it. Keep local screening outcomes separate because Cameraperson submissions bypass screening.

Record grants, suspensions, reinstatements and appeals with the policy version and reason. If a badge changes, refresh permissions promptly and preserve the original submission history. The method of grant, renewal, human oversight and appeal remains open. For the first pilot, explicitly designate qualified Reviewers, Editors and Directors so the first contributor has an audience for their work.

## Professional coverage and crowd footage

**Plan for four Player+ camera operators per event.** Their separate recordings give the production a reliable starting point even when no member submits a clip. The four are a staffing assumption. The number of recordings available at any moment can vary with camera changes, additional fixed cameras, outages and permissions. The Cameraperson badge belongs to the member workflow. Professional crews use Player+ production credentials.

### Illustrative camera plan

| Operator | Example position | What this perspective adds |
| --- | --- | --- |
| 1 | Front of house, centered | A steady view of the full stage and a dependable return shot during the concert |
| 2 | Front pit, audience left | Vocalist, close performance detail and interaction with the front row |
| 3 | Front pit, audience right | The bass player’s hands and exchanges with the drummer |
| 4 | Mobile at the stage wing | A side view of the band and, at selected moments, a reverse shot looking out at the audience |

Confirm positions with the crew for each venue. If Operator 4 turns toward the crowd, their stage-side angle is unavailable during that interval. A fixed reverse camera is an option where continuous crowd coverage is desirable. The plan assumes neither a fifth operator nor continuous audience coverage.

### Source availability

1. Register each professional source, including its operator, label, event timing, intended subject, live availability and permitted downstream uses. Keep the mixed program, isolated recordings and program audio separately identifiable.
2. Ingest isolated live feeds where available. Bring local recordings onto the event timeline after the show if they cannot be delivered live. Professional footage follows production clearance. Every member clip still follows the human review path below.
3. Show Directors and Editors one synchronized source list with **Player+ crew**, **Cameraperson** and **Participant** labels. Distinguish origins from subjects. A **Crowd view** can be one short interval in a longer professional recording. A search for the bass player can return both professional and approved member angles.
4. Permit only production-cleared intervals in the relevant output. Mark limitations such as **Director use only**, **Replay only** or **Unavailable**. A source cleared for the official broadcast may require separate clearance for independent camera selection.

## Capture and human review

### From the phone to the queue

1. **Join the event.** Show the event name, recording window, capture rules and intended uses of contributed footage. Confirm eligibility before recording. Explain that a clip may appear in several Director feeds and in personal replays. Capture the member’s acknowledgement against the current event terms.
2. **Record and preview.** Associate the recording with the event, contributor, camera session and an estimated position on the event clock. Record timing uncertainty so the system can flag material that needs alignment. Let the contributor review, discard or submit the clip. Each submitted version has a unique identifier.
3. **Choose the review path.** Verify the member’s active Cameraperson badge at submission. Send footage from a verified Cameraperson directly to upload and label it **Cameraperson** throughout human review. For everyone else, randomly select a few frames across the submitted clip and run the local check on the device. The number of frames, model and acceptance criteria remain open. Tie the result to that version of the clip. A changed clip needs its own check.
4. **Transfer and confirm.** Upload eligible material in resumable parts. Confirm receipt only after the platform verifies that the complete clip is playable and matches the submission. A retry reuses the submission identifier. A temporary loss of connectivity preserves the local copy and the last confirmed transfer position.

| My clips state | What the member sees or can do |
| --- | --- |
| Checking on device | Progress and an option to cancel. A screening rejection ends this submission locally. |
| Check interrupted | Retry the check. An interrupted check cannot qualify footage for upload. |
| Waiting for connection or uploading | Progress, resume and cancel controls. Explain when the phone must remain active. |
| Awaiting human review | Receipt confirmed. Show the source label where applicable and allow withdrawal. |
| Held for review | The clip needs further assessment. Keep it out of production while unresolved. |
| Approved or rejected | Show the decision, approved interval if applicable, reason where available and any permitted next action. |

### The Reviewer’s desk

A Reviewer claims a clip from an assigned event. Exclude their own submissions, including when they hold both badges. For the pilot, start with one independent decision per clip and assign escalations to a second qualified Reviewer. Keep the clip on hold until the escalation is resolved. Show the full submitted picture and audio, duration, event position, source label and applicable review criteria. Random frame checks can miss material between samples. Both submission paths require a human decision before the footage becomes eligible.

The Reviewer can **Approve**, **Reject**, **Escalate** or **Release** an assignment. Require a reason for rejection or escalation. Release returns unfinished work to the queue. An abandoned claim expires so a disconnected Reviewer cannot block a clip indefinitely. Record the reviewer, submission version, policy version, decision, affected interval and time. If another decision or withdrawal has intervened, refresh the assignment before accepting further action.

For live events, display the time remaining for a clip to reach the Director before its moment passes. Review late footage for possible use in the recorded edition. If demand exceeds review capacity, show the backlog to production staff and continue the approved program. A missed deadline never grants approval.

Estimate the minimum number of simultaneous Reviewers by multiplying peak clips per minute by average review seconds per clip, dividing by 60 and rounding up. A peak of 30 clips per minute at 20 seconds each occupies 10 Reviewers continuously. Schedule extra capacity for bursts, escalation and breaks. These are example inputs for rehearsal.

### What an accepted camera means

Approval covers the exact footage reviewed. The simplest pilot accepts or rejects each submitted clip in full. If partial approval is enabled, the Reviewer marks precise in and out points and previews the retained section before confirming. Apply the same limits to previews, sound, derived clips and playback.

Suppose one phone supplies three consecutive 20-second clips. The first and third pass review. The middle clip remains pending. The camera has two available intervals separated by a 20-second gap. Its next upload needs a new decision. Trimming, dissolves and automatic camera selection must all respect those boundaries.

Approved intervals can enter the Director queue once timing, media quality and permitted use are verified. Show the contributor **Approved · Aligning** when synchronization still needs attention. A Director’s choice to leave an eligible shot unused has no bearing on its availability for authorized personal replay.

## Directing and editing

### Set up a production

The Director selects an event, names the feed, writes a short description and sets its visual approach. For *The Rhythm Section*, the brief might favor long shots of the bassist’s hands, two-shots with the drummer and occasional wide shots to establish the stage. Choose live coverage, a recorded release or both. Name a cleared fallback source and confirm the production audio before going live.

The Director queue groups cleared professional footage and approved member material by event time. Each card shows a preview, camera, contributor credit, Cameraperson label where earned, duration, available interval and live deadline. Filter by time, shot, subject where indexed or camera. Several Directors may independently use the same approved shot. Taking it into one production leaves it available to the others.

### Direct a delayed live feed

Show the venue clock, outgoing program position and delay together. The lead time must accommodate recording, transfer, human review, alignment and the Director’s decision. Set the delay through rehearsal with representative venue connectivity. No delay can guarantee that every submission arrives in time.

For example, a 12-second shot starts 30 minutes into the event. The outgoing feed trails the venue by 90 seconds. If the shot becomes ready 65 seconds after it began, the Director has 25 seconds to cue its opening. If the opening has already aired, offer only the remaining usable portion for a live cut. Label a completely elapsed shot **Replay only**.

Use separate **Preview** and **On air** panes. A Director can audition a shot, queue a switch at an event time, cancel it or take an eligible angle at the current program position. Check availability again at the switch. Keep the selected program audio continuous. At the end of a short clip, return to the designated fallback unless another valid shot is queued. If all cleared sources fail, use the event’s approved holding screen.

### Work with Editors and publish a recording

An invited Editor opens the brief and builds a sequence from approved material. Allow trims, ordering, transitions, audio adjustments and time-specific notes. Save revisions with author and parent version. If two people change the same section, preserve both proposals and show the conflict for resolution. The Director can compare, request changes, accept a revision or restore an earlier one. Only the Director commits a switch or publishes an edition.

Preserve the live sequence as aired. Start the recorded edition from a copy or a new assembly. Maintain a mapping from each output interval to its source and original event time. Removing five minutes of intermission moves a shot at event minute 50 to replay minute 45. Repeating a solo creates two replay positions for the same event interval. Store both so cuts, credits and later corrections remain accurate.

Before release, check every referenced interval, transition, audio source and availability window. Show unresolved issues at their positions on the timeline. Publish a named version after Director confirmation. Later edits remain private until another version is released.

### Withdrawals and corrections

When an approved withdrawal or restriction takes effect, remove the interval from selection, cancel queued uses and switch any affected live output to the cleared fallback. Flag affected drafts, published editions and saved personal cuts. Block further delivery of the restricted interval, including cached versions. Show the Director every affected position and offer a valid replacement or removal. Preserve the decision history and require a fresh eligibility check before restoring any use.


## Following and discovery

### Discover a Director through a show

A fan watching a concert opens **Other feeds** and sees *The Rhythm Section*, directed by a member whose work they enjoy. They can follow that Director without leaving playback. A week later, a notification brings them to a different artist’s show because the same Director has a new feed.

Each feed card shows the label, Director, editorial description, event, availability and access terms. A Director’s profile brings together their published work, upcoming productions, public credits, badges and **Follow** control. A viewer can browse several interpretations of one event or explore one Director’s work across many events. Keep drafts, private cuts, review activity and qualification scores off public profiles.

### Notify followers

- Put new releases in **Following** and send an in-app notification when a feed first becomes playable. Let members opt into push or email, mute a Director, or unfollow.
- Distinguish an optional upcoming reminder from an availability alert. A routine live cut, edit or reconnect must never trigger another release alert. A separately published concert film can have its own alert.
- Open the named feed from the notification. If a purchase is needed, show the offer first. If access has expired or the feed was withdrawn, explain what changed and offer other available versions of the event.

## Watching and self-curation

### Choose the experience

| Choice | Availability | Viewer action |
| --- | --- | --- |
| Official program | Live or recorded, where offered | Watch the designated production. |
| Director’s feed | When published for live viewing or replay | Choose a labeled interpretation and follow its Director. |
| My replay | After the event ends, within the member’s replay access | Select accepted cameras, follow a subject or refine a private cut. |

The event page shows which experiences are available now. For a live-only event, explain the lack of replay before purchase. When an event ends and processing continues, show **Preparing cameras** and let members watch any ready program. Make eligible footage available as it clears. A Director’s decision to leave a shot out of a production does not remove it from the camera chooser.

### Choose a camera or a subject

Open **My replay** at the current event time. The viewer has two starting points.

1. **Cameras** shows synchronized previews with labels such as *Stage left* and *Balcony*. A coverage strip marks the intervals available from each camera. Selecting a camera keeps it selected wherever footage exists. For a gap, show when its next shot starts and offer **Jump to next shot** or a fallback. An optional split view can show several synchronized angles with one audio track on supported devices.
2. **Performers** shows available subjects and the amount of coverage for each. Selecting **Bass player** lets the picture move between cameras as the performer moves. Show the proposed sequence and flag gaps or uncertain matches. Let the viewer correct a choice, lock a preferred camera for a passage or undo the change.

Previews, suggestions and playback use only professional material cleared for that purpose and human-approved member footage available to this viewer. A ten-second approved clip from a phone makes only those ten seconds available. If overlapping cameras cover the same solo, count the solo once when reporting coverage.

### Find yourself in the crowd

A fan remembers waving from the balcony during the encore. They choose **Crowd view**, select the encore and browse the stage camera’s approved audience shots. They pause on the moment they recognize themselves and save a private bookmark. This gives people who attended a different reason to replay the concert.

- Show a **Crowd view** entry when the event includes permitted reverse shots. Expose time, song or chapter, and audience area when known. Describe left and right from the audience’s perspective. Offer a small venue reference so the reversed view is easy to interpret.
- Allow scrubbing, stepping through frames and moving to the previous or next available crowd shot. Preserve the connection to the song. **Back to performance** resumes at the corresponding event time.
- Start with visual browsing by the member. The pilot does not collect selfies, identify audience members by name or build a searchable face index. Any automated identity matching would require a separate proposal. Bookmarks remain private and inherit access and withdrawal rules.
- If the fan’s area never appears, explain available coverage without implying the person was found or absent. If no shots are available, omit the entry or explain the restriction. Give members a reporting control at the exact frame.
- Agree on audience filming notices, sensitive areas, which crowd shots may be offered separately and the process for removing a shot with the venue and rights team before release. A restriction applies to previews and saved bookmarks as well as video.

### Handle gaps explicitly

Offer two ways to interpret “I only want to see the bass player.”

| Option | Behavior | Duration shown |
| --- | --- | --- |
| **Bass player only** | Play matching sections in event order. Skip uncovered time in both picture and sound. Mark each jump. | Running time of the selected sections |
| **Keep the whole concert** | Use the chosen fallback during gaps, then return to the bass player. | Full concert duration |

For instance, if the bassist disappears for 20 seconds, the first option skips those 20 seconds. The second might show the official program while the song continues. Offer only permitted fallbacks. If none covers a gap, explain the limitation before the viewer commits. If no match exists, offer manual selection without charging for an empty result.

### Keep time across screens

Use one event clock. Switching cameras halfway through a solo keeps the same beat and continuous program audio. Mark deliberate skips separately. A condensed edit maps each passage back to the original event time. If another feed omits that moment, offer the nearest available passage and show where it starts. For live feeds with different delays, show the time difference before jumping to the live edge.

Desktop viewers can scrub the timeline and compare previews. Phones use a compact camera drawer. TVs use a remote-friendly list and **Resume my replay**. Where text entry or editing is impractical, let a member prepare the experience on a phone or the web and open it on the TV with the same account.

### Save and revise

Save a private sequence of source references, in and out points, audio choices and fallback rules. Keep a previous version when the viewer revises a cut. Recheck access when reopening it. Mark withdrawn passages and offer to repair the cut. A saved sequence cannot extend the ticket window.

Distinguish a private replay from a Director’s published feed in the interface. A future qualification process could let members submit a private cut as a work sample for Director status with their explicit consent.

Optional sharing would send a link that checks the recipient’s access. Any future path from a private cut to public distribution would require separate publishing permission and editorial approval.

## Inference and pricing

### Estimate the work

A viewer could describe a replay in their own words.

> Follow the bass player. Favor close-ups of his fretboard, show him interacting with the drummer, and cut to the full stage during applause.

Translate the request into editable choices. Ask for clarification if preferences conflict, such as demanding the bassist in every frame while also requesting audience shots. Show what existing footage can support and which parts require additional analysis.

| Work requested | Proposed pricing basis |
| --- | --- |
| Manual camera selection, switching and trimming | Include with replay access. |
| Use existing performer tags or previously analyzed intervals | Include or charge a small disclosed fee under the event’s terms. |
| Find an unindexed performer or detail | Estimate the footage requiring fresh analysis across eligible sources. |
| Interpret instructions or assemble a custom edit | Estimate language processing, visual analysis and any additional rendering separately. |

Keep reusable event analysis separate from work specific to one viewer. Reuse permitted event metadata across requests. Estimate new work from the type of inference and minutes of source footage requiring it. A two-minute solo covered by four cameras may require eight minutes of analysis. The pricing policy, included allowances and margins remain open.

### Show a quote before paid work

If the request incurs a fee, present an explicit offer alongside an included alternative. The following example assumes continuous playback with an agreed fallback. This example assumes the ticket permits repeated viewing. All figures are illustrative.

| Your personalized concert | Example |
| --- | --- |
| Running time | 134 minutes |
| Available sources | 47 camera sources in total, including the four professional angles in this example |
| Estimated bass player coverage | 102 minutes, with the official program for the remaining 32 minutes |
| Estimated preparation | 90 seconds |
| Additional one-time fee | €3.50 |
| Playback | Unlimited replays of this saved cut during the existing viewing window |

Offer **Create for €3.50**, **Edit request** and **Choose cameras manually**. Show currency, total payable, quote expiry, replay expiry and any coverage uncertainty. Keep the event purchase distinct from the personalization charge. A material change to cost, coverage or fallback requires renewed consent.

### Deliver and settle

Show preparation progress and allow the viewer to continue watching. Make the finished sequence available under **My replays**. If processing fails, preserve the request for retry.

The proposed charging unit is one successfully delivered cut. Charge once at most for the accepted quote, including across retries and reconnects. Release any payment hold on failure or an empty result. Require acceptance of a revised offer for materially reduced coverage. Replaying a saved cut or manually trimming it incurs no further inference fee. Quote any new paid analysis before a revision starts. Define cancellation, withdrawal and refund terms before enabling paid orders.

## Platform and operational requirements

### A shared record of the event

The platform needs to answer four questions for every displayed frame. Where did it come from? When did it happen? Who approved its use? May this viewer see it now? The proposed records below describe product needs without prescribing a storage engine or streaming protocol.

| Record | Minimum information to retain |
| --- | --- |
| Event and access policy | Venue clock, capture window, event state, territories, authorized uses, ticket rules, replay period, master audio and fallback |
| Member and grant | Member ID, badge, qualification evidence, scope, effective dates, event assignments and changes |
| Source and clip | Professional or member origin, event, camera session, contributor, source version, duration, offsets, clock drift, alignment confidence and media references |
| Review | Local outcome or Cameraperson exemption, human decisions, reasons, reviewer, version and approved intervals |
| Search index | Time range, subject or shot label, source, confidence, correction history and version of the underlying analysis |
| Feed and edition | Director, label, collaborators, state, versioned sequence, mapping to event time, release status and credits |
| Personal replay | Owner, selected ranges, fallbacks, edits, access dependencies, private settings and revision history |
| Quote and order | Work estimate, tariff version, amount, currency, consent, expiry, completion, payment reference and remedy |
| Follow and notification | Member, Director, channel preferences, release identifier and delivery status |

Use a stable event clock derived from production timing where available. Estimate offsets and drift for phones, then verify synchronization against reference audio or another production cue. Keep uncertain clips available for correction by authorized staff. Hold them out of synchronized playback until they pass. Preserve separate professional angles only where the production can supply them and permits their use.

### Operating controls

- **Event configuration.** An authorized Player+ operator can separately enable member capture, delayed Director feeds, personal replay, performer indexing, crowd browsing and paid assistance. This operational responsibility does not assign the future Producer badge.
- **Access and consent.** Record which sources may appear live, on replay, in private cuts or in partner deliveries. Keep member submissions out of syndication unless separately authorized. Check access for previews, full playback, casting, downloads where offered and shared links. Define retention and deletion periods for rejected, abandoned, approved and withdrawn clips.
- **Privacy.** Use event-specific performer labels and approved reference material. Restrict the first subject search to participating performers. Keep audience identities, raw location data, review activity and private requests out of public discovery. Give contributors and viewers a way to report a clip or publication.
- **Resilience.** Keep official playback independent of review, editing, recommendations and billing for custom work. If indexing fails, keep manual camera choice. If review stalls, preserve pending work and continue with cleared sources. If a Director disconnects, execute only valid queued choices, then use the agreed fallback.
- **Accessible controls.** Support keyboard and screen-reader navigation on desktop, labeled touch targets on mobile and visible remote focus on TV. Pair color with text for every state. Preserve caption alignment through switches and intentional skips when captions are available.
- **Operations dashboard.** Show upload failures, age of the oldest pending submission, active Reviewers, unaligned footage, live deadlines, fallback use, playback errors and outstanding paid jobs. Let authorized staff pause new contributions or a single feed without interrupting the main show.

### Rehearsal targets

Validate these proposed targets on representative devices and networks before making any performance commitments.

| Measure | Proposed test |
| --- | --- |
| Synchronization | At least 95% of sampled cuts land within 100 ms of the reference audio. Inspect outliers individually. |
| Camera response | The 95th percentile time from selection to the first frame of a prepared angle is at most one second. Continuous playback keeps audio running. |
| Live readiness | Measure the full interval from the first captured frame to availability in the Director queue. Size the broadcast delay to cover the observed 95th percentile plus editorial lead time. Rehearse at the expected peak arrival rate. |
| Reliability | Interrupt transfers and repeat publication and payment requests. Each original action must produce at most one submission, release alert per follower per channel, or charge. |
| Isolation | Disable the review, subject indexing and personalization services in separate tests. The official program continues in all three. |

## Acceptance scenarios

These are end-to-end acceptance tests for the proposed implementation. Execute each before enabling the corresponding capability. The decision IDs link the tests to the product direction above.

| Test | Scenario | Observable result |
| --- | --- | --- |
| A01 · P01 | Record on mobile, briefly lose connectivity, then sign in on desktop | Transfer resumes. One clip appears in both histories with the same status. No desktop installation is required. |
| A02 · P02–P04 | Submit the same test material using Participant, Reviewer-only, Cameraperson-only and dual-badge accounts | The first two take the local path. The last two show a Cameraperson label and skip only that check. Only Reviewers can assess another contributor’s clip. |
| A03 · P03 | Test pass, rejection and interruption with controlled random samples | Only a completed pass reaches upload on the Participant path. Changing the clip invalidates the earlier outcome. |
| A04 · P04–P05 | A dual-badge member tries to review their own submission while two other Reviewers claim it | The member cannot review their own work. A single current assignment can commit a decision. Stale actions refresh. |
| A05 · P05, P09 | Approve two clips from one camera with an unreviewed clip between them | The middle interval appears in no Director preview, viewer thumbnail, transition or personal replay. Both cleared intervals remain selectable after the event even if unused. |
| A06 · P05–P07 | Two Directors use one clip. An Editor revises only the first production | Both feeds keep their labels and independent revisions. The Editor cannot change the second or publish the first. |
| A07 · P07 | Approval arrives after a live slot has passed | The fallback stays on air. The clip can still enter the recorded edit. The as-aired sequence remains recoverable subject to withdrawals. |
| A08 · P08 | Follow a Director, publish a new feed, reconnect and edit it, then unfollow | The initial release generates one alert per enabled channel. An edit creates no duplicate. Later releases do not alert the former follower. |
| A09 · P09 | Switch cameras during a solo, then reopen the saved replay on another supported device | The switch preserves time and audio. The saved selection resumes at the corresponding event position within the access window. |
| A10 · P09 | Request bass-player coverage during a known 20-second absence | Strict playback omits 20 seconds. Continuous playback uses the chosen fallback for 20 seconds. Neither silently substitutes an unrelated performer. |
| A11 · P09–P10 | Decline or let a quote expire, retry an accepted order twice, and simulate an empty result on another request | Manual choice remains available. Expired offers require confirmation of a new price. Exactly one completed order is charged. Empty results cost nothing. |
| A12 · P07, P09 | Withdraw a clip referenced by a live queue, a published edit and a saved replay | All affected positions are located. The live fallback takes over. The other experiences block that interval and show repair choices. |
| A13 · P02, P11 | Change a member’s badge while their browser is open | The next privileged action checks the current grant. A Producer label alone confers no unspecified power. |
| A14 · P12 | Register four crew cameras and one fan phone. Keep one camera recording locally until the event ends. | The Director can use cleared live angles. The delayed recording joins the same timeline after alignment. The phone still requires review. |
| A15 · P13 | The stage camera turns to the audience twice in the encore. A member finds their section, saves a bookmark and returns to the performance. | Crowd browsing lists only cleared intervals. The bookmark opens at the right moment. Returning to the performance preserves the event time. |
| A16 · P13 | An event has no approved audience shots, or an operator withdraws a previously bookmarked crowd shot. | No restricted thumbnail or video remains accessible. The member sees an explanation and can continue watching the concert. |

## Pilot and success measures

### Proposed decision for the founders

Authorize planning for **one concert with explicit recording and replay permission**. Choose a band with distinct performance roles, a dependable program mix and four Player+ camera operators recording separate angles. Plan a reverse shot during the encore, subject to venue and artist approval. Recruit a small group of contributors, independent Reviewers, Editors and two Directors with different briefs. Brief the artist and venue on exactly which footage fans can see.

| Stage | What to demonstrate | Decision before expanding |
| --- | --- | --- |
| Rehearsal | Run mobile submission and desktop review on a recorded song. Build two Director cuts and a bass-player replay. Test navigation from the stage to a crowd shot and back. Withdraw a source during the test. | Verify source permissions, timing, review quality and complete removal from playback. |
| Concert pilot | Keep the official show available. Test live directing privately against a delayed clock. Release approved Director editions, follows, manual camera choice and any cleared crowd shots during replay. | Compare viewer uptake, repeat viewing and review workload with the expectations set before the show. |
| Public live feeds | Open a delayed Director feed once a rehearsal demonstrates sufficient review capacity and a dependable fallback. | Confirm that official playback and editorial standards hold under load. |
| Assisted replay | Test indexed performer choice, then natural-language instructions. Show simulated quotes before enabling payment. | Validate coverage, accuracy and demand. Enable real charges only after commercial terms, cost accounting and remedies are agreed. |

Native desktop development, creator compensation and public distribution of personal cuts each require their own decision. They can proceed independently if justified.

### What to measure

The primary pilot question is whether control over the picture brings fans back. Define the **repeat viewing rate** as the share of distinct replay viewers who start a second intentional viewing session on a later day within the event window. Exclude reconnects, previews and automated starts. Use an event with a multi-day replay window for this measure.

| Question | Measure |
| --- | --- |
| Do people contribute usable footage? | Unique submitters, approved minutes by source and percentage of event time with at least two eligible cameras |
| Can review keep pace? | Submissions per minute, decisions per staffed hour, review wait at the median and 95th percentile, missed live slots and audited error rate |
| Do additional feeds matter? | Distinct viewers who choose a Director feed or an alternate camera divided by eligible viewers, plus time watched in each mode |
| Do attendees revisit the crowd footage? | Crowd view opens, private bookmarks and repeat visits among viewers with access, without collecting audience identities |
| Do Directors bring an audience? | Follows per distinct feed viewer, notification-to-play conversion and later viewing of a different artist through that Director |
| Does subject selection work? | Share of requested time with usable matches, audited correctness of selected shots, manual corrections and fallback minutes |
| Can paid cuts support themselves? | Accepted quotes divided by quotes shown, completed paid cuts, net fees less incremental cost per cut, refund rate and shared indexing cost by event |
| Does the main experience hold up? | Official stream startup, stalls, support contacts, unauthorized exposure incidents and duplicate charges |

Compare with a similar release or a randomized invitation where practical. Track the viewing window, audience size and differences in promotion. Report raw counts beside rates. One concert can establish feasibility and audience behavior. A later release is necessary to test whether followers return for a different artist.

Keep shared event costs visible. For a positive contribution per paid cut, divide incremental fixed event costs by average contribution per cut and round up to estimate break-even orders. Include review staffing, synchronization and shared indexing once. Subtract per-order inference, rendering, delivery, payment charges and any agreed revenue share from net receipts without counting an expense twice.

Agree commercial and audience thresholds before recruitment. Pause the affected feature immediately for unapproved exposure, duplicate charging or degradation of the official broadcast. Investigate the cause and repeat the failed test before resuming.

## Decisions still needed

| Decision | Suggested owner | Needed by |
| --- | --- | --- |
| Which venue and four camera positions will we use? Which performer references, crowd views, replay windows and territories are permitted? | Production and rights team | Pilot selection |
| What are the clip limits, sampling policy, rejection criteria, review quorum, escalation and appeal rules? | Editorial and member operations | First rehearsal |
| Which devices must support capture, what happens on unsupported phones and what connectivity can the venue provide? | Mobile and production engineering | First rehearsal |
| What evidence, thresholds and oversight grant each badge? Who can suspend one? | Product and editorial leads | Opening membership beyond invited testers |
| What does a Producer do, and how does someone qualify? | Founders and production lead | Before activating Producer privileges |
| Which feeds count as new releases, what credits are public and how do contributors control their identity? | Product and artist relations | Public release |
| How long may sources, rejected clips, derived metadata and saved cuts be kept? How are withdrawals handled after purchase? | Rights, support and operations | Before accepting pilot material or paid orders, as applicable |
| Which assistance is included, how is work priced and how are creators or rights holders paid? | Commercial and finance leads | Paid experiment |
| What evidence warrants funding native macOS or Windows clients? | Product and engineering leads | After web benchmarks |

## The first demonstration

Follow one shot from the phone through human review to two destinations. A Director can use it in *The Rhythm Section*. A viewer can find it independently by choosing the bass player. Removing that shot should update both experiences while the official concert continues.

## Appendix A. Future film storyboard

**Creative brief.** Take the viewer on a continuous journey from the audience to an overhead view of the venue, then finish on stage looking back at the audience. The same fan anchors the first and final shots. The timings below propose a 40-second concept film. This is a creative reference for a future production.

| Time | Picture and camera movement | On-screen information and sound |
| --- | --- | --- |
| 0–6 s | Start at a concertgoer’s eye level. Their phone rises into view as the bass player begins a phrase. A friend in a distinctive jacket stands beside them. | Let the sound of the room establish the fan’s position. Keep the opening free of labels. |
| 6–13 s | Rise smoothly over that row. Reveal other members recording, the aisles and the stage. Keep the original fan’s position easy to follow. | Briefly highlight two member phones as potential contributors. Their clips still require review. |
| 13–26 s | Settle into a true bird’s-eye view. Highlight the four professional positions in sequence, with the stage held in a consistent orientation. | Use short labels. **1 Full stage** covers the whole band. **2 Front row** catches the singer. **3 Rhythm section** follows the bass and drums. **4 Stage wing** looks across the band and out into the house. |
| 26–34 s | Move toward position 4 and descend to stage height. Turn with the camera until the whole house opens up in front of the viewer. | Fade the labels. Maintain the same musical phrase across the move and bring up the audience sound. |
| 34–40 s | Hold the view from the stage. The same two friends wave from the opening row. End on the crowd, with enough time for the viewer to recognize them. | A discreet **Crowd view** label connects the final image to the replay feature. Let the cheers finish the sequence. |

Use the actual seating plan and confirmed camera placements for a venue-specific production. A virtual overhead move can establish geography without assuming an aerial camera operates above a live audience. Maintain the same stage, fan positions and sight lines throughout. The reveal depends on visual continuity and requires no identity recognition.
