# OpenAI Skydive: competitive intelligence for Talby V3

Researched 15 December 2026, one day after launch. Skydive is real and verified from OpenAI's own pages. Almost every performance figure below is a vendor claim; no independent benchmark exists yet. Nothing here was tested hands-on: Skydive runs only on macOS and needs a ChatGPT Pro plan (US$100 a month and up), and this project has neither.

**Update, 22 December 2026 [V]:** Skydive has been on **Windows** since 18 December, in the ChatGPT desktop app ([OpenAI](https://openai.com/index/meet-skydive/), [Help Center](https://help.openai.com/en/articles/20001745-using-skydive-on-mac-and-windows)). During a holiday promotion, ChatGPT Plus users outside the EEA, UK and Switzerland, and Business Standard seats everywhere, can try it free for up to 60 minutes a week at Default speed, until 2 January 2027, 10:00 PT. "Talby has Windows, Skydive does not" is no longer true and must not be claimed anywhere.

Labels: **[V]** verified from a primary source (OpenAI's page or official account), **[R]** reported by press or named early testers, **[H]** our hypothesis.

## 1. What it is

- **[V]** "Skydive in ChatGPT": you speak or type, and ChatGPT operates your computer live. It clicks, types and moves between apps, and can draw circles, arrows and text over the screen to teach you (example: layer masks in a photo editor). Announced 14 Dec 2026. ([OpenAI: Meet Skydive](https://openai.com/index/meet-skydive/), [OpenAI on X](https://x.com/OpenAI/status/2132557293476823050))
- **[V]** Perception is a **live video stream of the whole desktop** sent to the model, replacing the older screenshot loop. Voice goes to the model as a stream of audio tokens, and it starts the first step while you are still talking. Built on the GPT-6 family (the page benchmarks against GPT-6.1 Terra).
- **[V]** Control: a stop button, Escape twice, or the start shortcut stops it. Moving your mouse takes over ("user inputs always win"). Mouse speed is adjustable.
- **[V]** Safety: a real-time monitor checks what it is about to say or do and can block it. It pauses for a few seconds for review before some actions, such as sending a message or permanently deleting files. **[R]** The monitor is a two-stage system: a probe on the model's activations, then a reasoning reviewer for flagged cases ([TechCrunch](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/)).
- **[V]** Privacy: screen video, images and microphone audio are "never stored or retained". A transcript, a text summary of the screen and an action record may be kept if safety checks flag a concern. Everything is processed in OpenAI's cloud.

## 2. Availability and price (verified 22 Dec)

| | Skydive |
|---|---|
| Platform | ChatGPT desktop app for **macOS 26 or later** (since 14 Dec) and **Windows** (since 18 Dec). No Linux version is mentioned. |
| Who can use it | Pro users outside the EEA, UK and Switzerland; Business Premium users everywhere. Plus (outside those regions) and Business Standard seats: 60 minutes a week, free, until 2 January 2027 only. Free and Go: not listed. |
| Price | Pro 100 (US$100/mo), Pro 200, Pro 500 (US$500/mo). Fastest speed only on Pro 500. |
| Weekly time (if the whole allowance goes to Skydive) | Pro 100: 5 h · Pro 200: 10 h · Pro 500: 25 h (2.7 h at Fastest) · Business Premium: 5 h |
| Metering | Shares the ChatGPT and Codex allowance. **Idle listening also uses it.** |

Sources: [Meet Skydive](https://openai.com/index/meet-skydive/), [OpenAI on X (regions)](https://x.com/OpenAI/status/2132557299093017008), [Engadget](https://www.engadget.com/2345641/chatgpt-can-now-use-your-computer-while-you-tell-it-what-to-do/), [MacRumors on Pro tiers](https://www.macrumors.com/2026/04/09/openai-pro-subscription-tiers/).

**Implication for Talby (the biggest one):** the platform gap closed on 18 December; the region and price gaps have not. A Windows user in Greece, the EU or the UK can use Skydive only through a ChatGPT Business seat, and Pro users elsewhere pay at least US$1,200 a year for about 5 hours a week. Talby runs on Windows 10 and 11, in every region, free, with no time meter.

## 3. Claimed performance

- **[V]** 17× faster response (see-to-click) on Default and 26× on Fastest than existing ChatGPT computer use; "over 10× faster" overall. **[R]** Fastest can click about 300 times a minute.
- **[V]** OSWorld 2.1: accuracy "similar" to GPT-6.1 Terra computer use, about 2 minutes per task instead of 11. **No accuracy number was published.**
- **[V]** OpenAI's own stated limits: speed depends on how fast apps and websites respond; some apps cap how fast they can be operated.

## 4. Early user and tester evidence (day one)

Strengths reported **[R]**:
- Accessibility is the most-cited benefit. Demos show people with muscular dystrophy editing video by voice ([Engadget](https://www.engadget.com/2345641/chatgpt-can-now-use-your-computer-while-you-tell-it-what-to-do/), [Hacker News](https://news.ycombinator.com/item?id=50895017)).
- Broad reach: it played StarCraft II, made a bank transfer to a new payee in 1–2 minutes, moved Notion cards and drew diagrams ([daily.dev roundup](https://daily.dev/posts/openai-s-skydive-a-fast-computer-use-agent-tested-early-luzhy90tg)).
- The pause before send/delete was singled out as more interesting than the speed (HN).

Weaknesses reported **[R]**:
- **Cost and caps:** one tester used about 6% of a week's allowance in 15 casual minutes; idle listening is metered. HN calls it "absurdly token-intensive".
- **Mistakes happen fast:** a well-known tester had to stop it several times before a "disastrous" mistake and called it "very much a v1"; it ignored an open app and launched an older copy instead. It failed tic-tac-toe and Minecraft in a live session.
- **Privacy unease:** the main HN theme is streaming the whole desktop, including email and chats, to a cloud model ("a privacy nightmare"). Needs internet; offline it does nothing.
- **Discoverability:** a forum user needed 30 minutes to find the button ([OpenAI community](https://community.openai.com/t/meet-skydive-use-your-computer-at-the-speed-of-thought/1431315)).
- Repetitive jobs are still better as a script or a direct command; for web tasks, structured page access beat UI driving.
- Bot-detection worry: very fast, regular input timing on websites.

## 5. Unresolved questions

- Real task success rate (no published OSWorld score). EU/UK date for Pro. Whether memory or personalization applies to Skydive (the page says nothing). Behaviour on prompt injection from on-screen text. Price of the Fastest tier beyond "more cost".

## 6. Where Talby should and should not compete

**Do not compete head-on:** general-purpose, any-app, open-ended computer driving at frontier-model quality. Talby's on-device 4B model cannot match a GPT-6-class model watching live video, and paying for that inference contradicts the project rule that Mike funds no AI. Do not claim to be "faster than Skydive" or "better at computer use".

**Compete where Skydive is structurally weak:**

| Skydive constraint | Talby's credible answer | Evidence today |
|---|---|---|
| On Windows since 18 Dec, so Windows alone is no advantage | Exact results read back from Windows itself: ticked boxes, the exact words selected, before any edit | Windows CI on every push; native helpers |
| Not sold in EU/UK/CH to Pro users | Available everywhere, English-first | No region gate in the app |
| US$100+/month, 5 h/week, idle listening metered | Free, unmetered for everything on-device | No meter on local actions |
| Whole screen streamed to the cloud | Reads only windows you connect; on-device by default; Local-only mode sends nothing | CORE-005 "0 leaks" test |
| Needs internet | Works offline for commands, answers, dictation | On-device Qwen3 4B and Whisper |
| Mistakes happen at 300 clicks/minute | Approval before consequential steps, read-back verification, "undo that" | undo-journal, desktop-act read-back; V3 adds re-read after a click |
| Generic tasks need a model call every step | Common tasks are instant deterministic commands (35/40 instantly, sub-ms decision) | COMPETITIVE_BENCHMARK.md |

**Where Skydive is clearly ahead (be honest in marketing):** open-ended multi-app tasks, visual understanding of apps with poor accessibility trees (games, canvases), drawing teaching overlays anywhere, speed of agent loops, model quality.
