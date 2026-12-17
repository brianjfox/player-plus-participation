# Spike A: changing camera angle without interrupting the music

**Status: desktop Chrome half done. Phones, Safari and DRM are not tested, so the player design below is a recommendation, not yet a confirmed one.**

PRD target: the 95th percentile time from selection to the first frame of a prepared angle is at most one second, and audio keeps running.

```
npm run spike:switching:media   # builds test media with FFmpeg, about a minute
npm run spike:switching         # about 20 minutes; HEADED=1 to watch, N=… switches per cell
```

## What was tested

Four "angles" cut from the concept film in `docs/` (different crops, so they are frame-synchronous), each at 1280 wide and 2.5 Mbps, plus 426-wide previews at 300 kbps and a separate audio track. One-second segments and GOPs, with a half-second variant. A local server adds a fixed delay and one shared bandwidth limit. The page switches to a random other angle 16 times per cell at random points within a segment and measures, from the click:

- time to the first presented frame of the new angle,
- how long the audio clock failed to advance,
- picture-versus-audio error where video and audio are on separate elements.

Six strategies:

| Name | What it does |
| --- | --- |
| boundary | One player. Replace the buffered video ahead; the new angle appears at the next segment boundary |
| boundary05 | The same with half-second segments |
| seek | One player. Replace the current segment and seek in place to force it to show |
| standby | Audio on its own element; a second, hidden video element loads the new angle and the two swap |
| previews | Audio on its own element; all four angles already play as small previews. A switch shows the preview enlarged at once, and full quality follows at the next boundary |
| reload | Baseline: discard the player and load the new angle at the same position |

## Results

Chrome 159.0.8154.60, headless, 16 switches per cell.
| Network | Strategy | Latency median (ms) | Latency p95 (ms) | Over 1 s | Failed | Audio gap median (ms) | Switches with a gap | Sync p95 after switch (ms) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Local, unthrottled | boundary | 1123 | 1489 | 10/16 | 0 | 0 | 0/16 | same element | 16/16 landed on the planned boundary |
| Local, unthrottled | boundary05 | 798 | 981 | 0/16 | 0 | 0 | 0/16 | same element | 16/16 landed on the planned boundary |
| Local, unthrottled | seek | 45 | 53 | 0/16 | 0 | 231 | 16/16 | same element |  |
| Local, unthrottled | standby | 164 | 1037 | 1/16 | 0 | 0 | 0/16 | 28 | first-frame sync p95 28 ms |
| Local, unthrottled | previews | 13 | 31 | 0/16 | 0 | 0 | 0/16 | 20 | full quality median 1099, p95 1462 ms; first-frame sync p95 8 ms |
| Local, unthrottled | reload | 36 | 50 | 0/16 | 0 | 36 | 16/16 | same element |  |
| Home broadband (40 ms, 20 Mbps) | boundary | 1511 | 1640 | 15/16 | 0 | 0 | 0/16 | same element | 16/16 landed on the planned boundary |
| Home broadband (40 ms, 20 Mbps) | boundary05 | 1025 | 1143 | 8/16 | 0 | 0 | 0/16 | same element | 16/16 landed on the planned boundary |
| Home broadband (40 ms, 20 Mbps) | seek | 311 | 1451 | 1/16 | 0 | 231 | 16/16 | same element |  |
| Home broadband (40 ms, 20 Mbps) | standby | 378 | 1377 | 2/16 | 0 | 0 | 0/16 | 20 | first-frame sync p95 36 ms |
| Home broadband (40 ms, 20 Mbps) | previews | 24 | 32 | 0/16 | 0 | 0 | 0/16 | 3 | full quality median 1469, p95 1592 ms; first-frame sync p95 8 ms |
| Home broadband (40 ms, 20 Mbps) | reload | 276 | 494 | 0/16 | 0 | 276 | 16/16 | same element |  |
| Constrained (100 ms, 6 Mbps) | boundary | 1401 | 1832 | 16/16 | 0 | 0 | 0/16 | same element | 16/16 landed on the planned boundary |
| Constrained (100 ms, 6 Mbps) | boundary05 | 1278 | 1405 | 15/16 | 0 | 0 | 0/16 | same element | 16/16 landed on the planned boundary |
| Constrained (100 ms, 6 Mbps) | seek | 1685 | 2850 | 13/16 | 0 | 224 | 14/16 | same element |  |
| Constrained (100 ms, 6 Mbps) | standby | 2457 | 4240 | 16/16 | 0 | 0 | 0/16 | 1896 | first-frame sync p95 2526 ms |
| Constrained (100 ms, 6 Mbps) | previews | 12 | 29 | 0/16 | 0 | 0 | 0/16 | 24 | full quality median 2094, p95 2859 ms; first-frame sync p95 8 ms |
| Constrained (100 ms, 6 Mbps) | reload | 805 | 982 | 0/16 | 0 | 805 | 16/16 | same element |  |

For `previews`, "latency" is the time to the enlarged preview; the time to full quality is in the notes. With 16 switches per cell the 95th percentile is effectively the worst case observed.

## Findings

1. **Only showing an already-playing preview meets the target, and it does so on every network tested**: 12 to 24 ms median, about 30 ms worst case, no audio gap, preview within 8 ms of the audio at the moment of the switch. Full quality follows after 1.1 s (local) to 2.1 s (constrained) at the median. This matches the PRD's wording, "a prepared angle".

2. **Switching at a segment boundary never breaks the audio but is too slow on its own.** Chrome decodes about 0.4 s ahead of the picture, and a segment replaced inside that window is ignored until the next keyframe. So the wait is 0.5 to 1.5 s with one-second segments. Half-second segments met the target locally (981 ms worst case) and missed it on both throttled networks.

3. **Seeking and reloading interrupt the audio on almost every switch**, by about 230 ms for a seek and by the whole switch time for a reload. They are ruled out.

4. **A standby element is fast when the network is, and collapses when it is not.** It keeps audio unbroken, but it must fetch a full-quality segment before it can show anything: 2.5 s median on the constrained network, with the picture left up to 1.9 s out of sync.

5. **Separate audio and video elements hold sync well enough.** Slaving muted video to an audio element by nudging playback speed kept the picture within 3 to 28 ms of the audio at the 95th percentile (excluding the collapsed standby case). That is inside the PRD's 100 ms budget, but it is spent before alignment error and acoustic delay (see Spike B).

## Recommended player design

- Programme audio on its own element as the master clock; it is never touched by a camera change.
- The cameras the viewer can currently see in the chooser play as low-resolution previews slaved to that clock. These are the "synchronized previews" the PRD asks for anyway.
- A switch enlarges the preview immediately and replaces the main picture at the next segment boundary.
- Half-second segments for the main renditions, to shorten the low-resolution interval to under a second on a good connection.

Consequence for the build plan: a per-viewer playlist built on the server can at best behave like `boundary`. It is right for Director feeds, editions and playing back a saved replay, where the cuts are known in advance. Interactive camera choice needs this client-side player as well.

## Limits of this result

- Headless desktop Chrome on a fast Mac only. No Safari, no phones.
- No DRM. Player+ streams are DRM-protected; whether previews and several simultaneous elements work with the platform's key setup is unknown.
- Four previews cost 1.2 Mbps and four extra decoders. Phones limit simultaneous hardware decoders, so the phone design may need fewer previews or a single composite preview stream. An event with 47 sources can only keep a handful prepared.
- The angles are crops of one film, so encoding complexity is alike across them.
- The network model is a fixed delay and a rate limit, with no loss or variation.
