# Talby: what Mike and his guardian need to do

Everything Claude could do without you is done (see FINAL_REPORT.md). These are the steps only a person can do. They are in priority order. Each says who must do it, where to go, and what to send back.

**Never paste passwords, API keys or card details into the chat.** When a step creates a secret, keep it in a password manager. I will tell you where to paste it yourself.

---

## A. Things you (Mike) can do yourself

### A-1. Create the Talby code repository ✅ Done (1 Dec)
The code is in the private repository **Michalis21/talby-project**. Every change arrives as a pull request and is tested in the cloud on Windows and Linux before it's merged, so your PC no longer needs to be on. The cloud also builds the Windows helpers and the installer, then installs it on a clean Windows account and checks it. You don't need to do anything here.

### A-2. Let me see your Vercel projects (2 minutes, when you're at the computer)
Why: the website should get a private Preview link before it goes public. My Vercel connection can sign in but your team "librys" has not approved it yet.
1. Reply "Vercel ready" in the Talby project when you are at your computer.
2. I'll send a link. It only works for 10 minutes. Open it and click **Approve** (or **Authorize**).

Send back: "Approved".

### A-3. Try the latest build on your PC (about 30 minutes, when you're back)
Why: the cloud now proves installing, starting, single instance, quitting, uninstalling, the voice runtime and 157 native checks on a clean Windows account. What it can't do is listen to your voice, use your apps, or show you how it feels. That part needs you.
1. Open **https://github.com/Michalis21/talby-project/actions/workflows/installer.yml**, click the newest green run, and download **talby-installer-unsigned** under Artifacts. The cloud keeps it for 3 days. If it has expired, press **Run workflow** on that page and download it about 15 minutes later.
2. Unzip it, close any running Talby, and run `Talby-Setup-<version>.exe`. The installer isn't signed yet (B-4), so Windows SmartScreen will warn you. Choose **More info**, then **Run anyway**. Install it to `D:\Talby-dev\installed`.
3. On first start choose "Choose another folder…", then `D:\Talby-dev\current\profile`, then "Use this data and restart". Check your conversations and memory are there.
4. Turn on voice. Note how long enhanced voice takes to be ready, then quit Talby, open it again and note the time again (it used to take 11–59 s).
5. Open Intelligence → Speed and look at the timings.
6. If you have a laptop with 125% or 150% display scaling, open Talby there and check nothing looks cut off.
7. Say "open Discord", "open Steam" and "open my Downloads". Each should open and Talby should say it's done.
8. Say "open Spotify" and notice how quickly the pill stops listening (it should be about half a second after you stop). Then say "set a timer for…", pause, and finish with "…ten minutes". It must not cut you off.
9. Say "next song" three times. The second and third should be quicker than the first.
10. While you speak, the pill should show your words as you say them, with the new water animation. During a task with several steps, the pill should fill up step by step. If you don't like the new animation, say so and it comes out.
11. (From r7.0) Say "show my desktop" twice. Say "shut down in 30 minutes": an approval card should appear, then Windows' own shutdown notice. Then say "cancel the shutdown" straight away. Save your work before trying "put the computer to sleep".
12. (From r7.0) Dictate "sounds good see you at five" into Slack or WhatsApp: there should be no full stop at the end. Dictate "git status" into Windows Terminal: it should be lowercase with no full stop. Dictate "meet me at 5 p.m. tomorrow, e.g. at the cafe" into Notepad: you should never see "p. M." or "E. G.".
13. (From r7.1) Say "wake me up at" a time 2 minutes from now and check it rings. Start a 5-minute timer, then say "pause the timer", "resume the timer" and "add 2 minutes to my timer". Say "max volume", then "turn it down a bit" (turn your speakers down first).
14. (From r7.2) Ask by voice in Greek "Τι ώρα είναι;" and check that Talby answers on its own, without using AI. Type "anoixe to spotify". Say "Talby open Notepad" without a pause.
15. (From r7.3) Say "remind me tonight at 8 to call Anna" and check that the reminder shows 20:00. Stay silent for 5 seconds after pressing the shortcut: Talby should type nothing. Ask "what's the weather in london".
16. (New on GitHub, 1 Dec) Say "Turn Bluetooth off", then "Turn Bluetooth on", and check the Bluetooth tile in Quick Settings matches each time. The cloud machines have no radios, so this is the first real test. Don't try Wi-Fi off while something is downloading.
17. (New on GitHub, 1 Dec) Take a screenshot of a web page, then say "Read the text in this screenshot" and "Find the screenshot that says" plus a word from that page. Then say "Copy the text from my screen" and paste it into Notepad.
18. (New on GitHub, 1 Dec) With no on-device AI turned on and free AI connected, ask "What is the capital of France?". It should answer at once, with no 2.5 GB download message. Then ask "What is my bank address?": Talby should keep that on your PC and say why.
19. (New on GitHub, 1 Dec) Say "Set my volume to 40 percent", "Mute my computer" and "How much battery do I have?" on a laptop. The cloud machines have no speakers or battery, so this is the first real check.

Send back: "PC test done", the two voice start times, and anything that looked wrong. Nothing is uploaded and nothing is deleted.

### A-4. A 15-minute voice test (needed for the speed and accuracy report)
Why: every voice number so far uses computer-generated speech. Real voices are the only honest proof.
1. Open `D:\Talby-dev\current\Open Talby (current dev).cmd`.
2. In a quiet room, press the Talby shortcut and say each phrase in `VOICE_TEST_PHRASES.md` (in the Talby project files, folder `talby-release`): 30 English and 30 Greek.
3. Then turn on "Hey Talby" in Settings and say "Hey Talby, what time is it?" 20 times, then 20 more times with music playing.

Send back: "Voice test done". Talby saves timings only. No audio is uploaded.

### A-5. Restrict the Firebase key (5 minutes)
Why: the sign-in key is public by design, but it should only work for sign-in.
1. Go to **https://console.cloud.google.com/apis/credentials?project=talby-42614**.
2. Under **API Keys**, click the key named "Browser key (auto created by Firebase)".
3. Under **API restrictions**, choose **Restrict key** and tick **Identity Toolkit API** and **Token Service API**. Click **Save**.

Send back: "Firebase key restricted".

### A-7. Make the update signing key (10 minutes, only when you want automatic updates)
Why: installed Talby only installs updates signed with your key, so a hacked website can't push a fake update. Updates stay off until this and B-6 are done.
1. On your PC, open a terminal in `D:\Talby-dev\current` and run: `npm run release:keygen -- --out D:\Talby-keys`
2. Copy `D:\Talby-keys` to a USB stick and keep it somewhere safe. **Never** send the `.pem` file to anyone, me included, and never put it in the Talby folder.
3. The command prints a short public key. That one is safe to share.

Send back: the public key (the printed line), not the file.

### A-6. Tell me what "9.10" is
I found "Foundable" (foundable.com, the one with Ted the cloud). For "9.10" the closest match is Nine Ten Studios (nineten-studios.com), a design studio, but I'm not sure.

Send back: the link, or "skip it".

---

## B. Things your guardian must do (an adult is required)

These need an adult because they involve contracts, money, identity checks, or the legal responsibility for users' personal data. Mike can sit with them; it takes about an evening for B-1 to B-3.

### B-1. Decide who is legally responsible for Talby (first, before any public launch)
Why: under GDPR someone must be the "data controller" named in the privacy policy, and Stripe, OpenAI, Anthropic and Google all require an adult account holder.
1. Decide: the guardian as a sole trader, or a small company.
2. Ask a lawyer or accountant (in Greece) to confirm the choice and the minimum user age. Greece sets 15 as the age for consenting to online services (Law 4624/2019, Art. 21).
3. Have them review `PRIVACY_AND_DATA_MAP.md` and turn it into a privacy policy and terms of service.

Send back: the legal name to show as the controller, the minimum age, and links to the published privacy policy and terms (I'll then add them to the app, the website and the Stripe portal).

### B-2. AI provider accounts (for cloud answers)
Why: Talby's cloud AI has never answered a real question because there are no API keys. Consumer subscriptions (ChatGPT Plus, Claude Pro) don't count.
1. Anthropic: **https://console.anthropic.com** → sign up → **Billing** → add a card → set a **monthly spend limit** (start with €20) → **API Keys** → **Create key**, name it `talby-staging`.
2. OpenAI: **https://platform.openai.com** → sign up → **Settings → Billing** → add a card and a **usage limit** (€20) → **API keys** → **Create new secret key**, name `talby-staging`.
3. Gemini is optional. Only add it after B-1, because Google's API terms have age and commercial-use conditions.
4. Save both keys in a password manager. Do **not** send them to me.

Send back: "Keys ready (Anthropic, OpenAI)". I'll tell you exactly where to paste them once hosting (B-3) exists.

### B-3. Hosting for the Talby service (about €5–25 a month)
Why: accounts, cloud AI and payments run on a small server that doesn't exist yet. The website also needs a commercial plan, because Vercel's free Hobby plan is for non-commercial use.
1. Pick a host for the Node service (for example Render, Fly.io or Railway). Create an account with a card.
2. When Talby launches commercially, upgrade Vercel at **https://vercel.com/account/plans** to **Pro**.
3. Buy a domain (for example `talby.app`, if it's available) at a registrar.

Send back: the host's name, "account created", and the domain. I'll prepare the deployment settings. You paste the secrets into the host's **Environment variables** page yourself.

### B-4. Code-signing certificate (so Windows trusts the installer)
Why: without it, Windows SmartScreen warns every new user, and many will give up.
1. If you created a company in B-1: use **Microsoft Artifact Signing** (formerly Azure Trusted Signing) at **https://learn.microsoft.com/azure/trusted-signing/** (about $10 a month; requires identity validation of the organisation).
2. Otherwise: buy an OV code-signing certificate for an individual from a certificate authority (for example Certum or SSL.com), which will verify the guardian's identity.
3. Check current eligibility for Greece on the provider's page before paying.

Send back: which option you chose, and "certificate ready". I'll set up signing so the key is never shared in chat.

### B-5. Live payments (last, only after B-1 to B-3)
Why: Premium is ready in test mode. Real money needs an adult-owned Stripe account with business and bank details.
1. In **https://dashboard.stripe.com**, the guardian completes **Activate payments** (business details, bank account, identity).
2. Do not switch Talby to live mode yourself. Tell me, and I'll first prove the whole flow works in test mode on the hosted service.

Send back: "Stripe activated".

### B-6. Choose where updates and feedback go (with A-7)
Why: automatic updates need a web address that serves the installer and its signed `latest.json`, and "Send feedback" needs an email address or form. I won't invent either.
1. Decide the update address (for example a GitHub Releases page of the private repo made public for downloads only, or the Talby website on Vercel at `https://<site>/updates/`). It must start with https.
2. ~~Decide the feedback email~~ **Done 29 Nov:** Talby's email is librys2026@gmail.com (feedback, support and contact). It is in `src/release-config.json` and in the privacy and terms drafts.

Send back: the update address. I'll put it in `src/release-config.json` with the public key from A-7.

### B-7. Review the privacy policy and terms drafts
Why: needed before any public release. The drafts are `PRIVACY_POLICY_DRAFT.md` and `TERMS_OF_USE_DRAFT.md` in `talby-release`. They describe how Talby really handles data, but every `[[…]]` (who is responsible, contact, minimum age, refunds, liability, law) needs you and a lawyer. Nothing is published, and the installer asks no one to accept anything until you approve.

Send back: "approved" with your changes, or the lawyer's version.

---

## C. Steps that depend on outside providers (start after B-1)

| # | What | Where | Who | Why | Time |
|---|---|---|---|---|---|
| C-1 | Google OAuth consent screen with app name, logo, privacy policy URL | https://console.cloud.google.com/apis/credentials/consent?project=talby-42614 | Guardian | Sign-in screen shows "Talby" properly; required for calendar or Gmail later | Days to weeks for verification |
| C-2 | Google verification for Calendar and Gmail (Gmail needs a paid security assessment) | same page → **Data access** | Guardian | Calendar and email actions are blocked until then | Weeks |
| C-3 | Microsoft Entra app registration + publisher verification | https://entra.microsoft.com → App registrations | Guardian | Outlook and Microsoft calendar | Weeks |
| C-4 | Chrome Web Store developer account (one-time $5) | https://chrome.google.com/webstore/devconsole | Guardian | Publish the Talby Chrome extension | Days for review |
| C-5 | Test "Connect free AI" (r6.0): sign in with a free OpenRouter account inside Talby and press Authorize. Don't buy credits | https://openrouter.ai (Talby opens it) | Mike, with guardian OK (it accepts OpenRouter's terms) | Free cloud answers for hard questions. Without it Talby answers on this PC | 5 minutes |

Send back for each: "done" plus any app ID the page shows (IDs are not secrets).

---

## D. Optional, can wait until after launch

- **D-1.** Figma: your seat is "View", so I can read but not create designs. A paid Figma edit seat would let me keep a Figma copy of the design system. Not needed for launch.
- **D-2.** Delete the old copies `C:\Talby-dev` and `C:\Talby-backup` (all files are safely on D:). Only if you want the space.
- **D-3.** Microsoft Store listing (needs a Partner Center account).
- **D-4.** Linear or Notion, if you want the task list there instead of `RELEASE_READINESS_MASTER.md`.

---

**What "publish ready" needs:** A-1, A-3, A-4, B-1, B-4 and B-7 are the minimum for a free, local-only public release (the installer is built and was tested on your PC with r6.4). Cloud AI adds B-2 and B-3. Paid Premium adds B-5 and C-1.
