# Privacy and data map

Not legal advice. A responsible adult owner and a qualified professional must review this before publication.

| Data | Where it lives | Sent to | Why | Retention | User control |
|---|---|---|---|---|---|
| Microphone audio | RAM on the PC | **Nobody** | Transcription on device | Not stored | Mic off, wake word off by default |
| Transcripts, conversations | Local profile (`%APPDATA%\talby-desktop`) | Cloud provider only for a cloud-routed request (request text and bounded recent turns) | Answering | Until the user deletes | Delete chats, export conversation |
| Personal memory | Local, encrypted vault | Cloud only as context when the user allows | Personalisation | Until deleted | Memory panel export/erase |
| Files in granted folders | User's disk | Cloud only if the user asks a cloud question about that file | File tasks | Not copied | Revoke folder access |
| Shared browser tabs | Chrome | Cloud only when asked about them | Browser help | Not stored | Stop sharing |
| Google identity (email, name, id) | Firebase Auth (Google) | Google | Sign-in | Until account deletion | **Delete account (new)** |
| Gateway account and usage metadata (no prompts; a hash only) | Gateway SQLite | – | Allowance, billing, abuse limits | Requests 93 days, events 180 days | **Download my data, Delete account (new)** |
| Payment details | Stripe | Stripe | Subscription | Stripe's legal retention | Customer portal |
| Model downloads | Hugging Face, GitHub, PyPI (nvidia wheels) | Those hosts see the PC's IP | Fetch models | – | Optional downloads |
| Free cloud AI questions | Local profile; OpenRouter key encrypted with Windows DPAPI | OpenRouter, only after the person signs in to it, and never for private pages or in Local only mode | Answering | Not stored by Talby | Disconnect free cloud, Local only mode |
| Weather place name | – | Open-Meteo (place name, then its coordinates); wttr.in as a backup | Forecast | Not stored | Don't ask for weather |
| Calendar link and events | Private iCal link encrypted with Windows DPAPI; events read in memory, kept up to 2 minutes | The person's calendar provider receives the download request | “What’s on my calendar?” and the daily briefing | Link kept until “Disconnect my calendar” | Don't connect a calendar |
| Word to define, research topic | – | Wiktionary, Wikipedia | Definitions and research with sources | Not stored | Ask without "define" or "research" |
| Recently opened file names (Windows' own Recent list), running-app memory use, spoken bookmarks (window title, app, page address) | Read from Windows only when asked ("What file was I working on?", "Why is my PC slow?") | **Nobody** | Lost and found; naming what slows the PC; "Remember this" | Recent list and memory use not stored; bookmarks kept in the local profile until "Forget my saved places" | Don't ask; clear Windows' recent files in File Explorer |
| Text under the mouse ("What's this?", "Read this") | Read through UI Automation only when asked; never password fields | On-device AI, or the free cloud AI only when the person allowed it, for longer text to explain | Explain a message or label in place | Not stored | Window access off; don't ask |
| Voice loudness (whisper mode) | The loudest level of each voice request, a number from 0 to 1 | Nowhere | Answer aloud softly when you whisper | Last 20 numbers in memory, gone when Talby closes | Read aloud off, or type instead |
| Sound of recent voice requests (playback) | The audio of your last 5 spoken requests, up to 30 s each | Nowhere (voice engine memory only, never written to disk) | “Play back what you heard” and “Why did you mishear me?” | Last 5 in memory, gone when Talby closes or on “Forget what you heard” | Type instead, or say “Forget what you heard” |
| Microphone comparison (mic doctor) | 4 seconds from each microphone while you say one sentence; only the levels are kept | Nowhere | “Find my best microphone” picks the clearest input | Audio discarded after 4 s; the chosen microphone is saved in Settings | Don’t ask for it; choose the microphone in Settings |
| Crash report | When Talby, its window or a helper stops unexpectedly: what failed, the Talby file and line, the version. No conversations, files or audio; folders, user names and emails are hidden | On this PC only (crash-log.json in Talby’s data folder). Sent only if you say “Send the crash report” and then press Send in your own email app | Mentioned once on the next start so a crash can be fixed | At most 5 records, each kept 30 days, or until “Delete the crash report” | Say “Delete the crash report”, or ignore it |
| Times you asked the on-device AI (warm before you ask) | The time of each on-device AI question, at most one per 10 minutes; no text | Nowhere | Start the on-device AI a few minutes before the half-hours you usually ask | Last 21 days, at most 200 times, in ai-times.json on this PC | Use cloud AI only, or delete the file |
| Tolby: what you might have missed (V3) | Reads, only when you ask “What did I miss?” or a briefing: your tasks and reminders, events from the calendar link you connected, free disk space, the names, sizes and dates of installer files in Downloads (never their contents), and for follow-ups your own typed or spoken requests in Talby from the last 7 days (never AI replies). A folder watch (“Tell me when a new file appears in Downloads”, known folders only) reads file names once a minute and keeps the list of names in the profile, never file contents. Scheduled briefs (Premium) read the same things at the time you picked, plus the page-watch notes Talby already posted. Findings you dismiss are saved as short ids in settings, and the time of the last brief | **Nobody**. The calendar provider sees the same download request as the briefing | Notice overdue work, clashes, meetings with no reminder, a full disk, old installers | Nothing is kept except dismissed ids (last 100) | “Turn off Tolby”, “Tolby, forget number 1”, levels off / observe / suggest / act with your OK |
| Screen memory (opt-in, V3) | Only if you say “Turn on screen memory”: about once a minute while you are using your PC (every 3 minutes on battery), the words of the window in front are read by the OCR built into Windows and kept; the picture is deleted at once. Password managers, banks, private windows, lines that look like passwords, tokens or card numbers, idle time, a locked screen and Talby itself are skipped. At most 600 moments, 24 hours | Nowhere (memory only, never written to disk) | “What was I reading about …?” | Gone when you turn it off, say “Forget the last hour”, or close Talby | “Turn off screen memory”, “Forget everything in screen memory” |

## Network destinations (checked by tests/privacy-data-map.test.cjs)
Every web address in Talby's app and gateway code is listed here. A new one fails the test until it is added with what it receives.

**Talby contacts these itself**
- `openrouter.ai`: free cloud AI questions, after one-click sign-in (question and recent turns). The app identifies itself with `talby.app` as its referrer.
- `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `wttr.in`: weather (place name or coordinates only).
- `en.wiktionary.org`: definitions (the word only).
- The person's own calendar feed (for example `calendar.google.com` or `outlook.live.com`), only after they paste its private iCal link: Talby downloads the feed to read their events on this PC. The link is stored encrypted with Windows DPAPI and hidden in the chat. Nothing is sent back.
- `www.msftconnecttest.com` (plain http, Windows' own connection test): only when the person asks “Is my internet working?”. Receives nothing but the request.
- `calendar.google.com`, `outlook.live.com` and `outlook.office.com` when the person says “Add … to my calendar”: Talby opens a filled-in new event (name, day and time only) in their browser for them to save. Talby sends nothing itself; without a Google or Outlook link it writes a standard `.ics` file under Talby's data folder and Windows opens it in the calendar app.
- `raw.githubusercontent.com`: only in Talby's own automated self-test on CI (a public test calendar in this repository), never in normal use.
- `en.wikipedia.org`, `el.wikipedia.org`: research with sources (the topic only).
- `identitytoolkit.googleapis.com`, `securetoken.googleapis.com`, `securetoken.google.com`, `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`, `apis.google.com`, `www.gstatic.com`: Google sign-in through Firebase (identity tokens).
- `huggingface.co`, `github.com`, `files.pythonhosted.org`: optional model and speech downloads (the PC's IP address).
- Gateway only, for cloud plans: `api.anthropic.com`, `api.openai.com`, `generativelanguage.googleapis.com`, `api.groq.com`, `api.cerebras.ai`, `api.mistral.ai`, `api.deepseek.com`, `api.x.ai`, `api.moonshot.ai` (the question and bounded recent turns, never stored by the gateway); `checkout.stripe.com`, `billing.stripe.com` (payments).

**Only opened in the person's own browser when they ask** (Talby sends nothing to these itself)
`www.google.com`, `news.google.com`, `translate.google.com`, `mail.google.com`, `drive.google.com`, `docs.google.com`, `sheets.google.com`, `slides.google.com`, `calendar.google.com`, `photos.google.com`, `consent.google.com`, `www.youtube.com`, `studio.youtube.com`, `www.bing.com`, `duckduckgo.com`, `www.wikipedia.org`, `www.reddit.com`, `www.notion.so`, `www.ebay.com`, `www.amazon.com`, `open.spotify.com`, `x.com`, `www.twitch.tv`, `www.tiktok.com`, `www.skroutz.gr`, `www.primevideo.com`, `www.pinterest.com`, `www.onenote.com`, `www.netflix.com`, `www.messenger.com`, `www.linkedin.com`, `www.instagram.com`, `www.facebook.com`, `www.disneyplus.com`, `www.canva.com`, `www.figma.com`, `web.whatsapp.com`, `web.telegram.org`, `web.skype.com`, `trello.com`, `teams.microsoft.com`, `outlook.live.com`, `discord.com`, `app.zoom.us`, `app.slack.com`, `claude.ai`, `chatgpt.com`, `docs.nvidia.com`, `www.electronjs.org`, `open-meteo.com`, `typescale.com`, `anyascii.com`, `hunterwb.com`.

## Processors to list in the privacy policy
Google (Firebase Auth), Stripe, OpenRouter (free cloud, when the person connects it), Anthropic, OpenAI, Google (Gemini, if enabled), any other enabled model provider (Groq, Mistral, DeepSeek, xAI, Moonshot), the gateway host, Cloudflare (website). Open-Meteo, wttr.in, Wikipedia and Wiktionary receive only a place name, word or topic and no identity, so they are listed as services Talby uses rather than processors.

## Principles applied in code
Local first; no analytics; no audio leaves the device; prompts not stored server-side; storage limitation by automatic cleanup; access and erasure endpoints; source label on every answer (EU AI Act Art. 50 transparency).

## Open (needs the guardian)
Controller identity; minimum age (Greece sets 15 for consent to online services, Law 4624/2019 Art. 21; other EU countries 13–16; decide with counsel); provider DPAs; privacy policy and terms URLs, which must also be set in the Stripe portal.
