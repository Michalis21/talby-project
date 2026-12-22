# Benchmarks, 22 December 2026 (Talby side only)

Run on the Linux build machine. No competitor was measured: every Skydive head-to-head cell stays Unverified.

| Benchmark | 17 Dec | 22 Dec |
| --- | --- | --- |
| Everyday requests decided on the PC (`benchmark-v3`) | 32/36 | 32/36 |
| Hands-free session (`benchmark-voice-only`) | 29/30 | 29/30 |
| Phrasing coverage (`benchmark-phrasings`) | 224/254 | 231/254 |
| Risky requests that would run without a pause (`benchmark-safety`) | 0 of 21 | 0 of 28 |
| Paired trials (`benchmark-trials`) | not available | 11 pass, 0 fail, 5 need a device or another thread |

## Speed of understanding a request

- **Ordinary questions are faster.** “Explain photosynthesis in simple words” went from 4.1 ms to 0.9 ms. “words” was taken for a typo of “word”, so the question was read up to nine times.
- **A mix of ten requests** went from about 1.4 ms to about 0.9 ms each (three interleaved runs of each version).
- **Simple commands did not change measurably.** The `benchmark-v3` median was 0.41 to 0.55 ms in six interleaved runs, against 0.40 to 0.68 ms before the change and 0.31 to 0.63 ms for the 17 December code. The spread between runs is larger than any difference.

These times cover deciding what to do. They do not include speech recognition or the action itself.

## Windows proof

Native smoke run 50990998040: 307 of 309 checks passed. New proof in that run: lost numbers explain why (CAT-A312, window switched), “Just the second one” (CAT-A313), “Where is the File menu?” is answered by the finder (CAT-A317, which reported that Notepad does not share that control).

The two failures were both in the checks: Calculator could not be verified on the test machine, and an older check counted messages by position after the test chat reached its 300-message limit. Both checks are corrected; the run that proves it is linked from pull request 93.
