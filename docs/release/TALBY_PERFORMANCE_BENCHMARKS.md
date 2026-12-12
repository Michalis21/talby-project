# Windows measurements · 12 December

On e665151, Windows synthetic speech through the virtual microphone reached the shipped standard model on CPU (int8). All nine transcripts matched. The separate hands-free time query woke Talby and returned the time. The 486 MB download stopped at 73 MB, resumed at 77 MB and reached ready in 20 seconds including the interruption.

| Interval in milliseconds | Samples | Median | p95 |
|---|---:|---:|---:|
| End detection | 9 | 640 | 720 |
| Decode | 9 | 1,851 | 2,019 |
| Speech end to words | 9 | 2,491 | 2,663 |
| Speech end to reply | 6 | 2,505 | 2,701 |

Three controls lacked timed text replies. Keep them out of the reply denominator. The old counter stalled once the chat filled 300 slots. Sequence and chat checks now exclude stale and timer messages. Discard earlier timeout samples.

Repeat on two hardware classes with real microphones, quiet and noisy rooms and both supported languages. Record hardware, model, cold launch to interactive, peak memory, listening idle CPU and failures alongside percentiles. Use 30 or more attempts per condition before setting targets. Small synthetic samples cannot establish field accuracy or tail latency.

Combined repeat on b1c0e24 passed all 255 checks. All nine scripts matched. Median and p95 were 2,315 and 2,393 ms to words, 2,337 and 2,433 ms to six text replies. Two runs cannot establish a speed improvement.
