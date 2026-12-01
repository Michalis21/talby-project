# Competitive research

Read on 28 November 2026 from vendors' own pages (Firecrawl). Nothing competitor-side was tested hands-on, so every competitor fact is "advertised" unless a release note is cited. The fuller Nixi/Cowork/ChatGPT Work map from earlier today is in `research/TALBY_COMPETITIVE_MAP_2026-11-28.md`; this file adds the remaining products and the opportunity analysis.

## Products

| Product | What it is (advertised) | Source | Confidence |
|---|---|---|---|
| **Nixi** | Free voice assistant at the top of the screen (notch). Speech and AI run on the PC; goes online when asked. Dictation in 25 languages, commands, widgets, clipboard shelf, music UI (0.5.6). Homepage now mentions Windows **and Mac**. 0.6 beta adds agent, multiple "brains" (local, Claude, ChatGPT, Gemini, others), hand control | heynixi.app, 0.5.6 and 0.6 beta notes | High (vendor) |
| **Claude Cowork** | Goal-based tasks across user-selected folders and apps, polished docs/decks/sheets, scheduled unattended tasks, parallel subtasks, built-in browser, web/desktop/mobile, connectors (Microsoft 365, Amplitude…) | claude.com/product/cowork | High |
| **ChatGPT Work** | Project workspace: files, apps and knowledge to finished documents and decks, delegated tasks, "1,400+ plugins", plans before execution, templates | chatgpt.com/work | High |
| **Gemini** | Google's assistant for writing, research, coding, planning; tied to Google account and apps | gemini.google.com | Medium (page is thin) |
| **Replit** | "Self-driving company" platform, Agent 4 with parallel execution, design canvas, built-in auth and hosting | replit.com | High |
| **Lovable** | Plain-language app and website builder; payments, hosting, compliance; web, desktop and mobile | lovable.dev | High |
| **Foundable** (resolved) | foundable.com: "Build a business that runs on its own". An AI employee mascot, **Ted** (a smiling cloud), builds the site, social and outreach. Bright blue sky art direction. Built on Vercel | foundable.com, Vercel community post | High that this is the founder's reference: it matches "design reference" and shares Talby's mascot-plus-sky idea |
| **"9.10"** (unresolved) | Candidates: Nine Ten Studios (nineten-studios.com, an AI-native design and software house, "from a solid 9 to a perfect 10"); or a template-gallery "9.10/10" score. No AI assistant product by that name found | search 28 Nov | Low. Owner to confirm (see action guide D-3) |

## Where Talby can genuinely be better

For each: what the competitor offers, why it matters, the inconvenience, Talby today, gap, v1.0?, how to measure.

1. **Instant local actions, in Greek and English.** Nixi does commands but says it "cannot operate every app" and is English-first for commands. Cowork and ChatGPT Work are task delegators, not instant controls. Talby: 143 actions run deterministically in under 50 ms decision time, bilingual. Gap: human-voice accuracy unmeasured. **v1.0: yes.** Measure: 30 human utterances per language, success rate and time from end of speech to action.
2. **Trustworthy actions.** Cowork and ChatGPT show plans and ask approval; Nixi's agent is beta. Talby: plan review, permission prompts, never replays an interrupted external action, typed confirmation for deletion. **v1.0: yes.** Measure: 20-case prompt-injection and duplicate-action red-team set, 0 unauthorised actions.
3. **One intelligence, cost-aware.** Nixi 0.6 lets users pick a brain; Talby picks automatically per request with budgets and shows when it escalated. Gap: never run against real providers. **v1.0: P1, blocked on keys.** Measure: cost per successful task and quality on the routing benchmark set.
4. **Privacy you can see.** Nixi is local-first too, so this is parity, not a lead. Talby's edge is per-answer source labels and a data map. **v1.0: yes.**
5. **Finished deliverables** (Cowork, ChatGPT Work). Talby makes PDFs and documents locally, but no research reports with sources. **v1.0: no (P2).**
6. **Calendar and email.** All three big products have them. Talby is blocked on app verification. **v1.0: no.** This is Talby's largest visible gap.
7. **Design.** Lovable and Foundable show warm, illustrated, confident landing pages with a clear single promise; Replit organises complex agent progress clearly. Talby's Organic Intelligence direction (paper, forest, serif display, turtle) is distinct from all of them. Keep it; finish removing older CSS layers so every screen matches.

## Honest positioning

Talby should not claim to be "better than ChatGPT, Claude or Gemini". The supportable claim for v1.0 is narrower: *the fastest way to get everyday things done on a Windows PC by voice, in Greek or English, privately, with AI when you want it*.

## Terms notes

- Gemini API: Google's terms set age and commercial-use conditions. Needs the guardian's review before Gemini is enabled.
- Consumer subscriptions (ChatGPT Plus, Claude Pro, Gemini Advanced) do not grant API access. Talby needs separate API accounts.
- Mobbin was not used (its terms restrict AI derivative work).
