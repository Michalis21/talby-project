# Talby: what Mike and his guardian need to do

Everything Claude could do without you is done (see FINAL_REPORT.md). These are the steps only a person can do. They are in priority order. Each says who must do it, where to go, and what to send back.

**Talby costs you nothing to run.** Every step below has a free route. Steps that would cost money are marked *not needed while Talby is free*.

**Never paste passwords, API keys or card details into the chat.** When a step creates a secret, keep it in a password manager. I will tell you where to paste it yourself.

---

## A. Things you (Mike) can do yourself

### A-1. Create the Talby code repository ✅ Done (1 Dec, public since 2 Dec)
The code is in the repository **Michalis21/talby-project**. It became public on 2 Dec because private repositories only get 2,000 free cloud-test minutes a month and Talby's Windows tests used them up; public repositories get unlimited free minutes. Public doesn't mean open source: with no licence file, all rights stay with you, and nobody may reuse the code. No keys or passwords are in it. One optional 2-minute step, now free because the repository is public: **Settings → Rules → Rulesets → New branch ruleset**, target the default branch, tick **Require a pull request before merging** and **Require status checks to pass**, and save. Then nobody (me included) can change `main` without passing tests. Every change arrives as a pull request and is tested in the cloud on Windows and Linux before it's merged, so your PC no longer needs to be on. The cloud also builds the Windows helpers and the installer, then installs it on a clean Windows account and checks it. You don't need to do anything here.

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

### B-2. AI provider accounts — *not needed while Talby is free*
Talby answers on the PC first (on-device AI) and, for hard questions, through each person's own free OpenRouter sign-in (C-5). Neither costs you anything, and nobody needs your API keys. Paid Anthropic or OpenAI keys only matter if you ever sell a premium cloud plan.

### B-3. Hosting — *not needed while Talby is free*
Talby runs entirely on the person's PC; there is no Talby server to pay for. The free routes are:
- **Downloads and updates:** GitHub Releases on the public repository (B-6), free and unlimited.
- **Website:** GitHub Pages from the same repository, free (`https://michalis21.github.io/talby-project/`), or Vercel's free Hobby plan while Talby earns no money.
- **Sign-in:** Firebase's free tier already covers it.
A paid host and domain only matter for a paid premium plan later.

### B-4. Make Windows trust the installer, for free (guardian, about an evening)
Why: without a signature, SmartScreen warns every new user, and many give up. Certificates cost €100–300 a year, but there is a free route.
1. **Microsoft Store (free, recommended).** Since September 2025 individual developers register for free. Store apps are signed by Microsoft, so there's no SmartScreen warning, and the Store delivers updates on its own. The account holder signs Microsoft's developer agreement, which is a contract, so your guardian registers at **https://developer.microsoft.com/microsoft-store/register** (choose *Individual*), with you helping.
2. In Partner Center, reserve the name **Talby** and send me the three values under **Product identity** (Package/Identity/Name, Publisher and Publisher display name). They aren't secrets. I'll make the cloud build a Store package with them.
3. Until then, the installer from GitHub stays unsigned: people choose **More info → Run anyway**, as now.

Paid alternatives (only if you ever want to sell outside the Store): Microsoft Artifact Signing (about $10 a month, needs a company) or an OV certificate (Certum, SSL.com).

Send back: "Store account ready" and the three Product identity values.

### B-5. Live payments (last, only after B-1 to B-3)
Why: Premium is ready in test mode. Real money needs an adult-owned Stripe account with business and bank details.
1. In **https://dashboard.stripe.com**, the guardian completes **Activate payments** (business details, bank account, identity).
2. Do not switch Talby to live mode yourself. Tell me, and I'll first prove the whole flow works in test mode on the hosted service.

Send back: "Stripe activated".

### B-6. Choose where updates and feedback go (with A-7)
Why: automatic updates need a web address that serves the installer and its signed `latest.json`, and "Send feedback" needs an email address or form. I won't invent either.
1. **Free route (recommended):** GitHub Releases on the now-public repository. The update address is `https://github.com/Michalis21/talby-project/releases/latest/download/`. For each version you (or I, after you approve it) publish a release with `Talby-Setup-<version>.exe` and the `latest.json` signed with your key from A-7. Nothing to pay and no server to run.
2. ~~Decide the feedback email~~ **Done 29 Nov:** Talby's email is librys2026@gmail.com (feedback, support and contact). It is in `src/release-config.json` and in the privacy and terms drafts.

Send back: "Use GitHub Releases" (or another https address). I'll put it in `src/release-config.json` with the public key from A-7.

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
| C-4 | Chrome Web Store developer account (one-time $5, *optional*: the Talby extension can also be loaded from the Talby folder for free) | https://chrome.google.com/webstore/devconsole | Guardian | Publish the Talby Chrome extension | Days for review |
| C-5 | Test "Connect free AI" (r6.0): sign in with a free OpenRouter account inside Talby and press Authorize. Don't buy credits | https://openrouter.ai (Talby opens it) | Mike, with guardian OK (it accepts OpenRouter's terms) | Free cloud answers for hard questions. Without it Talby answers on this PC | 5 minutes |

Send back for each: "done" plus any app ID the page shows (IDs are not secrets).

---

## New from the 8 Dec round (PULSE thread)

Everything below needs a person. Nothing here costs money unless marked.

**You (Mike):**
- **A-8. Try the new voice and setup on your PC (15 minutes, with A-3).** After installing the newest build: (1) say a long sentence with pauses and check the live words no longer jump around and you aren't cut off after "open" or "remind me"; (2) ask a question, say "Hey Talby" while Talby is reading the answer aloud, and check it goes quiet at once; (3) maximize Talby and check it fills the screen; (4) open Access & extensions and press **Enable recommended access**; (5) in Personal memory, open "Bring memory from another assistant", copy the prompt into ChatGPT or Claude, paste the reply back, edit anything wrong and save. Send back anything that felt wrong.
- **A-10. Leave “Hey Talby” on for an hour of normal life (no effort).** With the wake phrase on, leave Talby running for an hour while the TV, a call or family talk is going on, then tell me whether it ever started listening or answered when nobody said “Hey Talby”. CI found no false wake-ups in 50 synthetic sentences, including near-misses like “Hey Toby”, but only a real room proves it (VOICE-009).
- **A-9. Confirm the artwork is yours.** Reply with who made the turtle mascot, logo and scene pictures (you, a friend, an AI image tool, which one). The legal register needs it; AI-generated art has its own terms.

**Your guardian:**
- **B-8. Brand check with a lawyer before a paid or wide launch.** The name "Talby" is registered by KDDI in Japan (phones, class 9), and an unrelated AI app already uses "Talby" (gettalbyapp.store). No EU or US mark was found. Ask whether to clear and file an EU trademark (about €850 for one class, *costs money, optional*). Details: `LEGAL_AND_LICENSING_REGISTER.md` section 4.
- **B-9. Lawyer questions from the licensing register.** Three short questions in `LEGAL_AND_LICENSING_REGISTER.md`: NVIDIA runtime downloaded from PyPI, EU AI Act art. 50 wording, and the minimum age for the cloud route.

**Optional, later:** fill the licence column of `notices/python-inventory.json` (I can do this in the next round).

**You and your guardian (legal check before meeting notes ship):**
- **B-10. Approve the meeting-notes consent notice.** Talby can now take meeting notes on this PC ("start meeting notes" … "stop meeting notes"): it transcribes speech with the on-device recognizer, saves no audio, and writes notes as a Word document. It is **switched off in every build** until you approve the wording below, because recording or transcribing other people needs their consent in many places (in Greece and most of the EU, everyone in a private conversation; in some US states, everyone too). Talby shows this before the first meeting and asks the person to say "start meeting notes" again:

  > Before Talby starts: tell everyone in the meeting that you're taking notes with Talby, and stop if anyone objects. In some places recording or transcribing a conversation needs everyone's consent. Talby transcribes on this PC, saves no audio and keeps the words only until your notes are written. Say "start meeting notes" again to begin.

  Questions for the lawyer: (1) is a spoken heads-up from the user enough, or must Talby also show a visible "notes on" sign to others (for example a line the user can paste into the meeting chat); (2) should the privacy policy name meeting transcripts as a separate category; (3) a minimum age for this feature.

  Send back: "meeting notes approved" (with any wording changes), and I'll switch it on.


---

## New from the 10 Dec night round (authentic Talby)

- **A-11 · Decide on "acts while you speak" (about 2.5 s faster for "Open Notepad").** Talby could start
  opening an app from the live words the moment you stop talking, instead of waiting for the final
  transcript, and keep the result only if the final words agree. The risk is a wrong app opening when the
  live words were misheard (it would then say so and leave it open). It touches the core voice path, so it
  was not built unattended. Send back: "build acts-while-speaking" or "skip it".
- **A-12 · Try four things on your own PC (5 minutes).** Point at any button or error and say "What's
  this?" (Window access must be on); say "Remember this" in a browser tab, then later "Where was that …
  thing?"; ask "What file was I working on this morning?". With Read aloud on, ask a few things in your
  normal voice, then whisper one: the answer should come back softly. Tell me anything that felt wrong or creepy.

## D. Optional, can wait until after launch

- **D-1.** Figma: your seat is "View", so I can read but not create designs. A paid Figma edit seat would let me keep a Figma copy of the design system. Not needed for launch.
- **D-2.** Delete the old copies `C:\Talby-dev` and `C:\Talby-backup` (all files are safely on D:). Only if you want the space.
- **D-3.** Microsoft Store listing: now part of B-4, because it's the free way to a trusted installer.
- **D-4.** Linear or Notion, if you want the task list there instead of `RELEASE_READINESS_MASTER.md`.

---

**What "publish ready" needs:** A-1, A-3, A-4, B-1, B-4 and B-7 are the minimum for a free, local-only public release, and none of them costs money. A-7 and B-6 add free automatic updates. B-2, B-3 and B-5 only matter for a paid premium plan, which Talby doesn't need.
