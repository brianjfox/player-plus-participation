# Spike B: placing phone clips on the event clock

**Status: algorithm chosen and working on synthetic audio. Not yet tested on a real venue recording, so the 100 ms target is not confirmed.**

Run with `npm run spike:alignment` (about 90 seconds). The figures below are from that command on 16 December 2026 with 30 trials per condition.

## What was tested

`synth.ts` generates a stand-in for the desk mix (drums repeating every bar, bass repeating every four bars, a melody that never repeats) and then a phone's version of it: delayed by 5 to 45 m of air, with room reflections, crowd noise and claps, a 150 Hz high-pass, soft clipping and a clock up to 60 ppm off. The phone's own guess at event time is wrong by up to 5 seconds either way. `align.ts` has to find where the clip belongs.

## Results

| Condition | Median error (ms) | 95th pct error (ms) | Within 100 ms |
| --- | --- | --- | --- |
| 5 s clip, music 10 dB above crowd | 0.0 | 0.1 | 100% |
| 5 s clip, music level with crowd | 0.1 | 7999 | 93% |
| 5 s clip, music 6 dB below crowd | 0.0 | 7499 | 93% |
| 5 s clip, music 12 dB below crowd | 0.1 | 7998 | 83% |
| 12 s clip, music 10 dB above to 12 dB below crowd | 0.0 | 0.1 | 97 to 100% |
| 30 s clip, same range | 0.0 | 0.1 | 100% |
| 12 s clip, level with crowd, boomy room | 24.6 | 79.9 | 100% |
| 12 s clip, 6 dB below crowd, boomy room | 23.5 | 73.9 | 97% |

A crew camera recording locally at 85 ppm drift: drift estimated at 85.2 ppm from three 12-second windows.

The near-zero errors are a property of the test, not the method: the synthetic phone hears a mathematically exact copy of the reference. Real recordings will be worse. The pattern of failures is the useful part.

## Findings

1. **Matching on beats does not work.** The first version compared onset envelopes, the usual cheap approach. It placed clips a whole number of bars away from the truth in most noisy trials (errors of exactly 2, 4 and 8 seconds), because a drum pattern looks identical every bar. The current version correlates partly whitened waveforms in 3-second chunks and lets the chunks vote, which gives the non-repeating parts of the music as much weight as the drums.

2. **When it fails, it fails by seconds, not milliseconds.** Of the 420 trials, 11 missed 100 ms, and 9 of those were 5-second clips. The 95th-percentile errors for those conditions are 7.5 to 8 seconds, the length of the repeating bass figure. Outside the boomy room, a clip is either placed almost exactly or placed in the wrong bar. That makes failures detectable, and it argues for a minimum clip length of about 10 seconds, or a tighter prior on shorter clips.

3. **A confidence gate is workable but costs automation.** Two measures come out of the aligner: how many chunks independently agree, and how far the winner stands above the runner-up.
   - Agreement of at least half the chunks and a winner 1.5 times the runner-up: 53% of clips accepted automatically, none wrongly.
   - The same with 1.2 times: 79% accepted, one wrongly (8 seconds out).
   - The remainder would go to the manual correction queue. Real data is needed to set this; the stricter gate accepted no trial with an error above 0.1 ms, so it turned away the boomy-room clips even though nearly all of them were within 100 ms.

4. **Reverberation uses up most of the budget.** In the boomy-room condition the aligner often locks to a strong reflection: median error 24 ms, 95th percentile 80 ms against a 100 ms target.

5. **Audio alignment cannot see how far the phone is from the speakers.** Sound takes about 2.9 ms per metre. A phone 34 m back hears the music 100 ms late, so aligning its audio to the desk mix places its picture 100 ms early. The errors above are measured after removing this; it comes on top. At 45 m it is 131 ms, which alone misses the PRD target. Options: correct from the ticket's section or the phone's reported position, accept it (picture leading sound is the less noticeable direction), or relax the target for distant seats. This needs a product decision.

6. **Clock drift is negligible for clips and essential for long recordings.** 60 ppm over a 60-second clip is under 4 ms. Over a two-hour local crew recording it is about 430 ms, so those must be drift-corrected; the estimate above shows that is straightforward.

## What is still needed to close the spike

- A real multi-track recording: desk mix plus phone clips from known positions in a venue, ideally from a Player+ production. Rerun `run.ts` against it.
- A decision on finding 5.
- Whether the phone app can supply a tighter prior than 5 seconds (network time at record start would shrink the search and remove most wrong-bar failures).
