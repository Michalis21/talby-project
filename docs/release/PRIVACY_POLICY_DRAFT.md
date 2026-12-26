# Talby Privacy Policy (DRAFT, not in force)

> **Draft for review.** Written in plain language from how Talby actually works in build 1.0.0-rc.47-dev.11. It is **not legal advice** and it isn't published or shown in the app. Before use, the responsible adult owner (guardian) and a qualified lawyer must review it and fill in every `[[…]]`. Nobody has accepted it or agreed to it.

Last updated: [[date]] · Applies to: the Talby app for Windows and the Talby website.

## Who we are
Talby is made by [[legal name of the person or company responsible, address]] ("we"). Contact: librys2026@gmail.com. [[If required: EU representative / data protection officer]].

## The short version
- **Talby works on your PC first.** Your voice is turned into text on your computer. Audio never leaves your PC.
- **No account is needed** for timers, apps, windows, files, voice and on-device AI.
- **No ads and no tracking.** Talby has no analytics, advertising or tracking code.
- **Cloud AI is optional.** When you choose a cloud answer, only the question and a few recent messages needed to answer it are sent to the AI provider that answers.
- **You can see, download and delete your data.**

## What stays on your PC
| What | Where | Leaves your PC? |
|---|---|---|
| Microphone audio | Only in memory while you speak | Never |
| Conversations and transcripts | Your Talby profile folder | Only the parts of a request you send to cloud AI |
| Personal memory (things you ask Talby to remember) | Encrypted on your PC | Only as context for a cloud answer, if you allow it |
| Facts you import from another assistant (you review each one first) | Encrypted on your PC, inside personal memory. Talby drops health, beliefs, sexuality, contact details, passwords and ID numbers before you see them, and you can remove any fact | Only as context for a cloud answer, if you allow it |
| Files and folders you give Talby access to | Where they already are | Only if you ask a cloud question about a file |
| Settings, word list, diagnostics | Your Talby profile folder | No (feedback is sent only by you, see below) |

## What leaves your PC, and why
| When | What is sent | To whom | Why |
|---|---|---|---|
| You sign in with Google (optional) | Your Google account email, name and id | Google (Firebase Authentication) and our service | To give you a Talby account |
| You use cloud AI through a Talby account | The request text and a few recent messages. We keep usage records (time, model, size, cost) and a one-way fingerprint of the request, **not the request itself** | Our service, then the AI provider that answers ([[list: e.g. Anthropic, OpenAI, Google]]) | To answer and to count your allowance |
| You connect "free AI" (optional) | Hard, general questions only, never personal text or files | OpenRouter, using **your own** OpenRouter account. Talby asks for providers that don't keep or train on the data | Free answers |
| You allow cloud actions (optional, asked separately) | Your request, the name of the window in front the names of its buttons and menus, and up to three similar tasks that worked before (button names and everyday words only). Never a picture, never what is written in fields, never from password, sign-in, bank or health windows | OpenRouter (only providers that keep nothing), or Groq or Mistral if you connected them, always with **your own** account | Work out the steps of a task on your screen |
| You allow words on screen for cloud actions (optional, asked separately) | Short labels read on your PC from the window in front, when an app names no buttons. No picture, no longer sentences | OpenRouter, using **your own** account, only providers that keep nothing | Work in apps that name nothing |
| You allow a picture for cloud actions (optional, asked separately) | One picture of one window with the readable words painted out, for something that is only drawn | OpenRouter, using your own account, a host that keeps nothing |
| The shared library (on; say “stop sharing” to turn it off) | For a task that worked twice: button names, keys and your request with any new word left blank, locked so it can be read only after three different places send the same one. You are told before the first time. The server also gets your network address and keeps only a salted hash of it | Talby’s library server (Supabase, EU) [[confirm legal basis with counsel]] |
| You paste your calendar's private link | Talby downloads your calendar feed from your calendar provider to read your events on your PC. The link stays encrypted on your PC | Your calendar provider (for example Google or Microsoft) | To answer questions about your calendar |
| You ask whether your internet works | Nothing about you; one request to Microsoft's connection test | Microsoft (www.msftconnecttest.com) | To check the connection |
| You ask about the weather | The place you name, or your saved city's map position. Nothing else about you | Open-Meteo (open-meteo.com), or wttr.in if Open-Meteo doesn't answer | To get the forecast |
| You ask Talby to research a topic or check a fact | The topic only, never your files or conversation | Wikipedia (Wikimedia Foundation) | To find cited sources |
| You ask what a word means | The word only | Wiktionary (Wikimedia Foundation) | To give the dictionary definition |
| You ask Talby to watch a web page for changes | A normal page request from your PC, like opening it in a browser | The website you named | To notice when it changes |
| You buy a plan | Payment details go straight to Stripe. We never see your card number | Stripe | Payment |
| Talby downloads a speech or AI model, or an update | Your computer's IP address, like any download | Hugging Face, GitHub, Python package hosts, [[update host]] | To get the files |
| You send feedback | Only what you see in the preview and choose to send, by your own email or form | librys2026@gmail.com | To fix problems |

## How long we keep things
- Account usage records: 93 days. Account events: 180 days. Then they are deleted automatically.
- Your account: until you delete it.
- Your PC: everything stays until you delete it in Talby or remove Talby's folder. Uninstalling Talby keeps your data, so a reinstall picks up where you left off. [[Decide: offer an "also delete my data" choice in the uninstaller.]]

## Your choices and rights
- **Download my data** and **Delete account** are in Talby → Account → Your data.
- Delete conversations, export a conversation, and erase personal memory in Talby's settings.
- Turn the microphone, wake word and cloud AI off at any time.
- Depending on where you live (for example under the EU GDPR), you can also ask us for access, correction, deletion, restriction or portability, and you can object or complain to your data protection authority ([[e.g. Hellenic DPA, www.dpa.gr]]). Contact librys2026@gmail.com.

## Legal bases (EU) [[confirm with counsel]]
Providing the service you ask for (contract); security and abuse limits (legitimate interest); payments and tax records (legal obligation); optional features you switch on (consent, which you can withdraw).

## Children
[[Minimum age to decide with counsel. Greece sets 15 for consent to online services (Law 4624/2019, Art. 21). Other EU countries set 13 to 16.]] Talby's on-device features need no account.

## Security
Account sign-in data and personal memory are encrypted on your PC with Windows' protection. Connections to our service use HTTPS. Updates are only installed if they carry our digital signature.

## Changes
We'll show a notice in Talby before a change that affects how your data is used.
