# Talby capability registry

Generated from `registry.json` (updated 2026-11-28). 190 actions.

| Status | Count |
|---|---|
| NOT STARTED | 23 |
| PLANNED | 4 |
| IN DEVELOPMENT | 0 |
| IMPLEMENTED | 129 |
| VERIFIED | 14 |
| BLOCKED | 20 |
| DEFERRED | 0 |

- **IMPLEMENTED**: Recognized and executed by real code, covered by automated tests with adapters, but not yet proven on a live Windows run (or quality not benchmarked).
- **VERIFIED**: Recognition and execution pass automated tests, and any operating-system effect has a recorded live run.

## Voice control and conversation

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 1 | Activate Talby by wake phrase | 1 | IMPLEMENTED | Hey Talby, wake up. | "Hey Talby" works locally but is a beta setting, off by default: it still misses in noisy rooms (noisy-room trial open). |
| 2 | Activate by keyboard shortcut | 1 | IMPLEMENTED | Open Talby. | Ctrl+Shift+Space is registered at start; the live run used a test shortcut, so the real one still needs a live check. |
| 3 | Start a listening session | 1 | IMPLEMENTED | Start listening. / Άκουσέ με | Typing or saying “Start listening” opens the microphone the same way as the mic button. Needs voice turned on in Settings. Evidence: tests/speech-output.test.cjs |
| 4 | Stop listening | 1 | VERIFIED | Stop listening. / Κλείσε το μικρόφωνο | Stops the local audio worker; covered by unit tests. Evidence: tests/command-language.test.cjs |
| 5 | Cancel the current operation | 1 | IMPLEMENTED | Cancel that. / Άκυρο | “Cancel that”, “Never mind”, “Forget it”, “Άκυρο” and “Ξέχνα το” cancel the running request and stop any reading aloud. Steps that already finished are not undone. Evidence: tests/speech-output.test.cjs |
| 6 | Pause an ongoing operation | 3 | IMPLEMENTED | Pause what you're doing. | Workflow pause exists in the app (Pause button); spoken "pause what you're doing" is misrouted to the music player. |
| 7 | Resume a paused operation | 2 | IMPLEMENTED | Continue. | "Resume my workflow" resumes a saved checkpoint; bare "Continue" is not recognized. |
| 8 | Repeat the previous response | 1 | IMPLEMENTED | Repeat that. / Επανάλαβε | Shows Talby's last answer in this conversation again. Reading it aloud needs text-to-speech (#12). Evidence: tests/productivity.test.cjs |
| 9 | Explain available capabilities | 2 | VERIFIED | What can you do? / Τι μπορείς να κάνεις; | Help and Explore commands list. Evidence: tests/core.test.cjs, tests/everyday-utilities.test.cjs |
| 10 | Follow-up using conversational context | 2 | IMPLEMENTED | Make the second option cheaper. | Clarifications and Spotify follow-ups keep context; cloud answers do not yet receive history (single message). |
| 11 | Switch between voice and text | 2 | IMPLEMENTED | Let me type this. | Composer and voice are both always available; no spoken switch. |
| 12 | Read an answer aloud | 2 | IMPLEMENTED | Read that aloud. / Διάβασέ το δυνατά | Uses the voices installed in Windows. Greek needs a Greek voice (Settings > Time & language > Speech). Talby says it is reading only once speech has started. Long answers are read up to about 4,000 characters. “Always read answers aloud” reads replies to spoken requests. Live Windows check pending. Evidence: tests/speech-output.test.cjs |
| 13 | Change speaking speed | 2 | IMPLEMENTED | Speak slower. / Μίλα πιο αργά | From 0.5× to 2× in steps of 0.25, or an exact value. Saved and read back. Evidence: tests/speech-output.test.cjs |
| 14 | Change the assistant's voice | 2 | IMPLEMENTED | Use a female voice. / Βάλε ανδρική φωνή | Chooses among the voices installed in Windows: next voice, female or male (by known voice names), or a voice by name. Plays a short sample. “List voices” shows the choices. Evidence: tests/speech-output.test.cjs |
| 15 | Switch command and dictation modes | 2 | IMPLEMENTED | Switch to dictation mode. | Separate shortcuts: Ctrl+Shift+Space for commands, Ctrl+Shift+D for dictation. No spoken mode switch. |
| 16 | Keep listening for a follow-up | 2 | IMPLEMENTED | Keep listening for my next instruction. | Follow-up window (3–60 s) setting; spoken request not mapped. |
| 17 | Handle interruptions | 3 | IMPLEMENTED | Wait, stop. / Περίμενε, σταμάτα | “Wait, stop”, “Stop talking” and “Never mind” stop the current request or reading. A sentence that is half-spoken while Talby is still recording is handled when recording ends, not instantly. Evidence: tests/speech-output.test.cjs |
| 18 | Natural-language corrections to an instruction | 2 | IMPLEMENTED | No, I meant Excel. / Όχι, εννοούσα Θεσσαλονίκη | “No, I meant Excel”, “Actually, make it 10 minutes”, “No, I meant 70” and “Όχι, εννοούσα Θεσσαλονίκη” re-read the previous request with the change and run it through the usual checks. The first action is not undone. If the change is unclear, Talby asks for the whole request. Evidence: tests/speech-output.test.cjs |

## Apps and operating system

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 19 | Open an application | 1 | IMPLEMENTED | Open Chrome. | Launch is confirmed by finding the app window (read-back); live Windows check pending for this build. |
| 20 | Close an application | 1 | IMPLEMENTED | Close Spotify. / Κλείσε το Spotify | Asks the app to close normally, so it can still ask to save; Talby never force-closes. Only closes a recognised app, never a window matched by title. Live Windows check pending. Evidence: tests/window-control.test.cjs |
| 21 | Switch to an open application | 1 | IMPLEMENTED | Switch to VS Code. / Πήγαινε στο VS Code | Windows can refuse to bring a window forward; Talby then says so and suggests the taskbar. Live Windows check pending. Evidence: tests/window-control.test.cjs |
| 22 | Minimize an application | 1 | IMPLEMENTED | Minimize Chrome. / Ελαχιστοποίησε το Chrome | Live Windows check pending. Evidence: tests/window-control.test.cjs |
| 23 | Maximize a window | 1 | IMPLEMENTED | Maximize this window. / Μεγιστοποίησε αυτό το παράθυρο | "This window" means the app in front when Talby was summoned, remembered for two minutes; otherwise Talby asks which app. Live Windows check pending. Evidence: tests/window-control.test.cjs |
| 24 | Restore a minimized window | 1 | IMPLEMENTED | Bring that window back. / Φέρε πίσω αυτό το παράθυρο | Live Windows check pending. Evidence: tests/window-control.test.cjs |
| 25 | Snap a window left | 1 | IMPLEMENTED | Put this window on the left. / Βάλε αυτό το παράθυρο αριστερά | Uses the connected-window flow: the window must be granted in Access & extensions first. Evidence: tests/window-control.test.cjs |
| 26 | Snap a window right | 1 | IMPLEMENTED | Put this window on the right. / Βάλε αυτό το παράθυρο δεξιά | Uses the connected-window flow: the window must be granted in Access & extensions first. Evidence: tests/window-control.test.cjs |
| 27 | Show open windows | 1 | IMPLEMENTED | Show my open windows. / Δείξε μου τα ανοιχτά παράθυρα | Lists app names only, not window titles, because titles can hold private text. Live Windows check pending. Evidence: tests/window-control.test.cjs |
| 28 | Open a website | 1 | IMPLEMENTED | Open YouTube. | Allow-listed destinations handed to the browser; page load not read back. |
| 29 | Open a website by description | 2 | NOT STARTED | Open the website where I manage my projects. |  |
| 30 | Search for an installed application | 2 | IMPLEMENTED | Find Photoshop on my computer. / Βρες το Photoshop στον υπολογιστή μου | Looks through Start menu shortcuts (yours and all users’). Some Microsoft Store apps don’t appear there. Finding doesn’t open the app; opening uses the supported app list. Live Windows check pending. Evidence: tests/planning.test.cjs |
| 31 | Open Windows Settings | 1 | IMPLEMENTED | Open my settings. / Άνοιξε τις ρυθμίσεις | Opens one of 23 fixed Windows Settings pages (home, sound, display, update, privacy and others). Opening a page changes nothing by itself. Evidence: tests/window-control.test.cjs |
| 32 | Adjust system volume | 1 | IMPLEMENTED | Set my volume to 40 percent. / Βάλε την ένταση στο 40 | Read-back in helper; live Windows check pending. Evidence: tests/system-controls.test.cjs |
| 33 | Mute or unmute | 1 | IMPLEMENTED | Mute my computer. | Live Windows check pending. Evidence: tests/system-controls.test.cjs |
| 34 | Adjust display brightness | 1 | IMPLEMENTED | Make my screen brighter. | Built-in displays only (WMI); live check pending. Evidence: tests/system-controls.test.cjs |
| 35 | Toggle Wi-Fi | 1 | IMPLEMENTED | Turn Wi-Fi off. | Opens Wi-Fi settings and says so; Talby can't flip the radio itself yet (WinRT Radio API needed). |
| 36 | Toggle Bluetooth | 1 | IMPLEMENTED | Turn Bluetooth on. | As 35. |
| 37 | Toggle Night Light | 1 | IMPLEMENTED | Enable Night Light. | Opens Night light settings; no public API to flip it. |
| 38 | Lock the computer | 1 | IMPLEMENTED | Lock my computer. / Κλείδωσε τον υπολογιστή | Verified by the lock-screen event; live check pending. Evidence: tests/system-controls.test.cjs |
| 39 | Check battery status | 1 | IMPLEMENTED | How much battery do I have? / Πόση μπαταρία έχω | Live check pending. Evidence: tests/system-controls.test.cjs |
| 40 | Change keyboard language | 2 | IMPLEMENTED | Switch my keyboard to Greek. / Άλλαξε το πληκτρολόγιο σε ελληνικά | Greek, English (US/UK), German, French, Spanish and Italian, only if that layout is already installed in Windows. Switches the app that was in front when Talby was summoned. Live Windows check pending. Evidence: tests/window-control.test.cjs |

## Quick utilities

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 41 | Basic calculations | 1 | VERIFIED | What is 235 multiplied by 17? | Exact rational arithmetic, unit-tested. Evidence: tests/calculator.test.cjs |
| 42 | Complex calculations (percentages) | 1 | VERIFIED | What is the percentage increase from 80 to 100? / What is 15% of 200? / Ποια είναι η ποσοστιαία αύξηση από 80 σε 100 | Percent of, percent change and part-of-whole. Other formulas go to the language model. Evidence: tests/everyday-utilities.test.cjs |
| 43 | Convert units | 1 | VERIFIED | Convert 12 inches to centimeters. / Μετάτρεψε 5 κιλά σε λίβρες | Length, mass, volume, temperature, speed, area and data (decimal). No currency (needs live rates). Evidence: tests/everyday-utilities.test.cjs |
| 44 | Calculate dates | 1 | VERIFIED | What date is 45 days from today? / How many days until Christmas? / Πόσες μέρες μέχρι τα Χριστούγεννα | Days, weeks, months, years from or before today; days until a date or holiday; weekday of a date. Evidence: tests/everyday-utilities.test.cjs |
| 45 | Convert time zones | 1 | VERIFIED | What time is it in New York? | About 120 cities in English and Greek. Converting a stated time between zones is not yet supported. Evidence: tests/everyday-utilities.test.cjs |
| 46 | Check the weather | 2 | IMPLEMENTED | What's the weather today? / Τι καιρό κάνει σήμερα; | Forecast from Open-Meteo; only the place name and coordinates are sent. Needs a city in the request or a saved one ("My city is Athens"). Needs internet. Evidence: tests/productivity.test.cjs |
| 47 | Weather forecast | 2 | IMPLEMENTED | Will it rain tomorrow afternoon? / Θα βρέξει αύριο το απόγευμα; | Uses the hourly chance of rain from Open-Meteo for the part of the day asked. Needs internet. Evidence: tests/productivity.test.cjs |
| 48 | Set a timer | 1 | VERIFIED | Set a timer for 12 minutes. / Χρονόμετρο για δώδεκα λεπτά | Timer record read back; English and Greek. Evidence: tests/timers.test.cjs, tests/core.test.cjs |
| 49 | Set multiple timers | 2 | IMPLEMENTED | Set one timer for 10 minutes and another for 25. | Runs as a two-step local plan; the plan run itself has not been exercised end to end in this build. Evidence: tests/everyday-utilities.test.cjs |
| 50 | Stopwatch | 1 | IMPLEMENTED | Start a stopwatch. / Ξεκίνα το stopwatch | State logic is unit-tested; the in-app glue is not. Kept in memory, so it resets if Talby restarts. No on-screen stopwatch card yet. Evidence: tests/everyday-utilities.test.cjs |
| 51 | Focus session | 2 | VERIFIED | Start a 25-minute focus session. / Ξεκίνα συνεδρία συγκέντρωσης για 25 λεπτά | A labelled timer. No break cycle or do-not-disturb yet. Evidence: tests/everyday-utilities.test.cjs, tests/timers.test.cjs |
| 52 | Break reminder | 1 | VERIFIED | Remind me to take a break in an hour. | Relative-time reminder. Evidence: tests/timers.test.cjs |
| 53 | Random choice | 1 | VERIFIED | Pick one of these randomly: pizza, sushi, tacos. / Flip a coin / Roll two dice / Διάλεξε τυχαία: πίτσα ή σουβλάκι |  Evidence: tests/everyday-utilities.test.cjs |
| 54 | Word definitions | 1 | IMPLEMENTED | What does ephemeral mean? | Answered by the language model (local or cloud); quality not benchmarked. |
| 55 | Translate a phrase | 1 | IMPLEMENTED | Translate "good morning, how are you" into German. | Answered by the language model; quality not benchmarked. |
| 56 | A city's local time | 1 | VERIFIED | What time is it in Tokyo? / Τι ώρα είναι στο Τόκιο |  Evidence: tests/everyday-utilities.test.cjs |
| 57 | Quick note | 1 | IMPLEMENTED | Note that I need to finish the physics assignment. | "Save a note: …" works (file picker); "Note that …" phrasing not recognized; no notes list. |
| 58 | Reusable text snippet | 2 | IMPLEMENTED | Save the copied text as my email intro snippet. / Αποθήκευσε το αντιγραμμένο κείμενο ως email intro | Saves copied text or Talby's last answer; "Copy my email intro snippet" puts it on the clipboard. Never replaces an existing snippet. Up to 100 snippets of 4,000 characters. Evidence: tests/productivity.test.cjs |

## Files and folders

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 59 | Find a file by name | 1 | IMPLEMENTED | Find my chemistry notes. | Inside connected folders, top level only, explicit phrasing. |
| 60 | Find a file by type | 1 | IMPLEMENTED | Find all PDFs in my Downloads folder. | Extension search inside connected folders, top level only. |
| 61 | Find recently modified files | 2 | IMPLEMENTED | Show me the files I edited yesterday. / Δείξε μου τα αρχεία που άλλαξα χθες | Looks only in connected folders (up to 20,000 items, 6 levels deep); shows the newest 20. Evidence: tests/file-operations.test.cjs |
| 62 | Find files by content | 3 | IMPLEMENTED | Find the document that mentions the Talby roadmap. / Βρες το έγγραφο που αναφέρει τον προϋπολογισμό | Searches text, Markdown, CSV, JSON, Word and Excel files in connected folders (first 2,000 files). PDFs aren't searched yet. Evidence: tests/file-operations.test.cjs |
| 63 | Open a file | 1 | IMPLEMENTED | Open my latest presentation. / Άνοιξε την τελευταία παρουσίαση | Opens documents, media and images in connected folders with their usual app. Never opens programs, scripts or shortcuts. Live Windows check pending. Evidence: tests/file-operations.test.cjs |
| 64 | Preview a file | 2 | IMPLEMENTED | Show me what's inside this PDF. | Reads text, CSV, Word and Excel in connected folders. No PDF text yet. |
| 65 | Reveal a file in its folder | 1 | IMPLEMENTED | Show me where report.pdf is stored. / Πού είναι το report.pdf | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Opens File Explorer at the file. Live Windows check pending. Evidence: tests/file-operations.test.cjs |
| 66 | Create a folder | 1 | IMPLEMENTED | Create a folder called Talby Research. / Δημιούργησε φάκελο Talby Research | Inside a connected folder with Read & create access. Undo sends the empty folder to the Recycle Bin. Evidence: tests/file-operations.test.cjs |
| 67 | Create a document | 2 | IMPLEMENTED | Create a text file called meeting notes. | Creates new text files in folders granted create access; never overwrites. |
| 68 | Rename a file | 1 | IMPLEMENTED | Rename budget.xlsx to Final Budget. / Μετονόμασε το budget.xlsx σε Final Budget | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Needs Read, create & organize access. Keeps the extension, never replaces a file, can be undone. Evidence: tests/file-operations.test.cjs |
| 69 | Copy a file | 1 | IMPLEMENTED | Copy report.pdf to my Talby folder. / Αντίγραψε το report.pdf στον φάκελο Talby | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Never replaces a file (picks "name (2)" instead) and checks the copy matches. Up to 2 GB. Evidence: tests/file-operations.test.cjs |
| 70 | Move a file | 2 | IMPLEMENTED | Move lab.pdf into my Chemistry folder. / Μετακίνησε το lab.pdf στον φάκελο Chemistry | Talby can't see a file you've selected yet, so name it ("Rename budget.xlsx…"); for "this file" it asks which one. Needs Read, create & organize access. Never replaces a file; can be undone. Evidence: tests/file-operations.test.cjs |
| 71 | Organize files by category | 3 | IMPLEMENTED | Sort Downloads by type. / Ταξινόμησε τα αρχεία στον φάκελο Downloads ανά τύπο | Shows the plan first and runs only after "Go ahead" (within 2 minutes). Needs organize access. Never replaces a file; can be undone. For "these documents" it asks which folder. Evidence: tests/file-operations.test.cjs |
| 72 | Batch rename | 2 | IMPLEMENTED | Number the photos in Holiday. / Αρίθμησε τις φωτογραφίες στον φάκελο Holiday | Shows the plan first and runs only after "Go ahead". Oldest first, named after the folder (Holiday 001.jpg…). Needs organize access; can be undone. Evidence: tests/file-operations.test.cjs |
| 73 | Find duplicates | 3 | IMPLEMENTED | Find duplicate documents in this folder. / Βρες τα διπλότυπα αρχεία | Compares exact contents (SHA-256) of up to 5,000 files. Lists them; never deletes. Evidence: tests/file-operations.test.cjs |
| 74 | Create a ZIP | 1 | IMPLEMENTED | Compress the Photos folder into a ZIP file. / Συμπίεσε τον φάκελο Photos | Up to 512 MB or 5,000 files. The new ZIP is read back and every file's checksum checked. Evidence: tests/file-operations.test.cjs |
| 75 | Extract an archive | 1 | IMPLEMENTED | Extract archive.zip. / Αποσυμπίεσε το archive.zip | Always into a new folder. Refuses unsafe paths, links, encrypted, ZIP64 and zip-bomb archives. Up to 512 MB archives. Evidence: tests/file-operations.test.cjs |
| 76 | Convert image format | 2 | IMPLEMENTED | Convert logo.png to JPG. / Μετάτρεψε το logo.png σε JPEG | PNG and JPEG only (HEIC, WEBP, GIF and BMP are refused with a clear message). Saved as a new file; transparent areas become white in JPEG. Needs a folder with Read & create access. Evidence: tests/images.test.cjs, scripts/electron-image-check.cjs |
| 77 | Resize an image | 2 | IMPLEMENTED | Resize photo.jpg to 800 pixels wide. / Άλλαξε μέγεθος στο photo.jpg σε 800 pixels | PNG and JPEG up to 50 MB and 80 megapixels; new size up to 20,000 pixels a side. By width, height, both, or a percentage. Saved as a new file beside the original. Evidence: tests/images.test.cjs, scripts/electron-image-check.cjs |
| 78 | Rotate an image | 1 | IMPLEMENTED | Rotate beach.jpg 90 degrees to the right. / Γύρισε τη φωτογραφία παραλία.jpg αριστερά | 90°, 180° or 270°. Saved as a new file; the photo's camera orientation tag and other metadata are not copied, and JPEGs are re-encoded at quality 92. Evidence: tests/images.test.cjs, scripts/electron-image-check.cjs |
| 79 | Summarize a PDF | 3 | IMPLEMENTED | Summarize report.pdf. / Κάνε μου περίληψη του report.pdf | Text PDFs only; scanned PDFs need text recognition (not yet) and encrypted PDFs are refused. Long documents are summarized from excerpts across the whole file, and the reply says so. Summary quality depends on the AI provider and is not benchmarked. Evidence: tests/pdf-text.test.cjs, tests/document-ask.test.cjs |
| 80 | Compare two documents | 3 | IMPLEMENTED | Compare these two versions and tell me what changed. | "Reconcile" compares two tables by key into a PDF; free-text diff not yet. |

## Clipboard and screenshots

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 81 | Read the clipboard | 1 | IMPLEMENTED | What's currently copied? / Τι έχω αντιγράψει; | Reads copied text only when asked; shows up to 2,000 characters. A copied image is named with its size but not read. Live Windows check pending. Evidence: tests/clipboard-screenshots.test.cjs |
| 82 | Search clipboard history | 2 | IMPLEMENTED | Find the link I copied earlier. / Βρες το link που αντέγραψα | Off until you say “Turn on clipboard history”. Kept in memory only (30 items, cleared on exit or “Turn off clipboard history”), with a visible on indicator. Skips passwords and items marked private by password managers. Live Windows run pending. Evidence: tests/clipboard-history.test.cjs |
| 83 | Restore a previous clipboard item | 2 | IMPLEMENTED | Copy the previous text I copied. / Αντέγραψε το προηγούμενο κείμενο που αντέγραψα | Uses the opt-in, memory-only clipboard history from #82. Live Windows run pending. Evidence: tests/clipboard-history.test.cjs |
| 84 | Save clipboard to notes | 1 | IMPLEMENTED | Save this copied text to my notes. / Αποθήκευσε το αντιγραμμένο κείμενο σε σημείωση | Uses the normal note save: you choose where the file goes, and Talby reads it back. Evidence: tests/clipboard-screenshots.test.cjs |
| 85 | Transform clipboard text | 1 | IMPLEMENTED | Convert the copied text to uppercase. / Κάνε το αντιγραμμένο κείμενο κεφαλαία | Upper, lower, title and sentence case, tidy spacing, one line, sort lines, remove duplicate lines, remove formatting, and word count. Each change is read back and can be undone once. Live Windows check pending. Evidence: tests/clipboard-screenshots.test.cjs |
| 86 | Translate clipboard text | 1 | IMPLEMENTED | Translate the copied text into English. / Μετάφρασε το κείμενο που αντέγραψα στα αγγλικά | The copied text (up to 12,000 characters) is sent to your chosen AI provider as a question; translation quality is the provider's and is not benchmarked here. Evidence: tests/clipboard-screenshots.test.cjs |
| 87 | Summarize clipboard text | 2 | IMPLEMENTED | Summarize what I just copied. / Συνόψισε το αντιγραμμένο κείμενο | The copied text (up to 12,000 characters) is sent to your chosen AI provider; summary quality is not benchmarked here. Evidence: tests/clipboard-screenshots.test.cjs |
| 88 | Pin a clipboard item | 2 | IMPLEMENTED | Keep this link in my saved clipboard items. / Καρφίτσωσε αυτόν τον σύνδεσμο στα αποθηκευμένα του πρόχειρου | Pinned items are saved as snippets, so they survive a restart; the rest of the history stays in memory only. Live Windows run pending. Evidence: tests/clipboard-history.test.cjs |
| 89 | Take a screenshot | 1 | IMPLEMENTED | Take a screenshot. / Τράβα ένα screenshot | Captures the display under the pointer, hides Talby during the capture, saves a new PNG in Pictures\Screenshots and reads it back. Live Windows check pending. Evidence: tests/clipboard-screenshots.test.cjs |
| 90 | Screenshot one window | 2 | IMPLEMENTED | Capture only Chrome. / Τράβα screenshot το Chrome | Finds the app's window through the Windows controls helper. A minimized window can't be captured. Live Windows check pending. Evidence: tests/clipboard-screenshots.test.cjs |
| 91 | Search screenshots | 3 | NOT STARTED | Find the screenshot containing the Talby logo. |  |
| 92 | Text from a screenshot (OCR) | 3 | NOT STARTED | Read the text in this screenshot. |  |

## Writing

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 93 | Dictate into the active application | 2 | IMPLEMENTED | Write this into the current text field. | Ctrl+Shift+D. Clean-up unit-tested (13 tests); typing helper compiles; live Windows check pending. Evidence: tests/dictation.test.cjs |
| 94 | Fix spelling and grammar | 1 | IMPLEMENTED | Fix the grammar in this paragraph. | Language model on text pasted into Talby; no selected-text pickup yet. |
| 95 | Make text more professional | 1 | IMPLEMENTED | Make this sound more professional. | As 94. |
| 96 | Shorten text | 1 | IMPLEMENTED | Make this much shorter. | As 94. |
| 97 | Expand text | 1 | IMPLEMENTED | Expand this into a detailed explanation. | As 94. |
| 98 | Change tone | 1 | IMPLEMENTED | Make this friendlier. | As 94. |
| 99 | Simplify text | 1 | IMPLEMENTED | Explain this in simple words. | As 94. |
| 100 | Text to bullet points | 1 | IMPLEMENTED | Turn this into a structured list. | As 94. |
| 101 | Extract action items | 2 | IMPLEMENTED | Find all the tasks mentioned here. | As 94. |
| 102 | Generate a title | 1 | IMPLEMENTED | Give this document a better title. | As 94. |
| 103 | Summarize long text | 1 | IMPLEMENTED | Summarize this in five sentences. | As 94; local model input is capped at 8 KB. |
| 104 | Translate a document | 2 | IMPLEMENTED | Translate contract.docx into Greek. / Μετάφρασε το report.pdf στα αγγλικά | PDF, Word, Excel and text files in a connected folder. The translation is shown in chat, not saved as a file. Long documents: only the first part (about 5,000 characters) is translated, and the reply says so. Quality depends on the AI provider and is not benchmarked. Evidence: tests/document-ask.test.cjs |
| 105 | Draft an email | 2 | IMPLEMENTED | Write an email asking for more information. | Text drafted in chat; not placed in a mail client. |
| 106 | Write a quick message | 1 | IMPLEMENTED | Write a quick message explaining that I will be late. / Γράψε ένα σύντομο μήνυμα ότι θα αργήσω | The AI drafts it in the chat; Talby never sends it. Copy it with “Copy that”. Quality depends on the AI provider and is not benchmarked. Evidence: tests/planning.test.cjs |
| 107 | Social media copy | 2 | IMPLEMENTED | Write a professional LinkedIn announcement. / Γράψε μια επαγγελματική ανάρτηση για το LinkedIn | Drafted in the chat, never posted. Quality depends on the AI provider and is not benchmarked. Evidence: tests/planning.test.cjs |
| 108 | Generate an outline | 1 | IMPLEMENTED | Create an outline for this presentation. / Γράψε ένα περίγραμμα για την παρουσίαση | Drafted in the chat. “This presentation” isn’t read automatically: paste or describe it, or ask about a file with “Summarize deck.pdf”. Quality not benchmarked. Evidence: tests/planning.test.cjs |
| 109 | Rewrite selected text in place | 2 | NOT STARTED | Rewrite only the highlighted paragraph. | Needs selection read and replace through the typing helper. |
| 110 | Correct dictated words | 2 | NOT STARTED | Replace the last sentence with this one. |  |
| 111 | Save a writing style | 3 | NOT STARTED | Save this as my preferred writing style. |  |

## Browser and web research

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 112 | Search the web | 2 | IMPLEMENTED | Search the web for the latest information about this topic. / Search in YouTube MrBeast / Ψάξε στο YouTube mrbeast | Opens the results page of Google or of a named site (YouTube, Wikipedia, Amazon, eBay, Skroutz, GitHub, Reddit, Maps and others). Results are not read back into Talby. Evidence: tests/mike-fixes.test.cjs |
| 113 | Open search results | 1 | NOT STARTED | Open the most relevant result. |  |
| 114 | Summarize the current page | 2 | IMPLEMENTED | Summarize this page. | Needs the Chrome bridge and a shared tab. |
| 115 | Questions about the page | 2 | PLANNED | What are the three most important points here? |  |
| 116 | Extract information from a page | 2 | PLANNED | Find the price and release date on this page. |  |
| 117 | Compare webpages | 3 | NOT STARTED | Compare these three products. |  |
| 118 | Summarize all tabs | 3 | NOT STARTED | Summarize everything I have open. |  |
| 119 | Search browser history | 2 | NOT STARTED | Find the website I visited last week about AI. |  |
| 120 | Search bookmarks | 2 | NOT STARTED | Find my saved design references. |  |
| 121 | Manage tabs | 2 | NOT STARTED | Close the tabs I no longer need. |  |
| 122 | Group tabs | 2 | NOT STARTED | Group all my Talby research tabs together. |  |
| 123 | Extract an article's key points | 2 | PLANNED | Read this article and give me its main arguments. |  |
| 124 | Verify a claim across sources | 3 | NOT STARTED | Check whether this statement is supported by reliable sources. |  |
| 125 | Multi-source research | 3 | NOT STARTED | Research this subject using several reliable sources. |  |
| 126 | Cited research summary | 3 | NOT STARTED | Create a research brief with source links. |  |
| 127 | Compare competing products | 3 | NOT STARTED | Compare these companies by features, pricing, and limitations. |  |
| 128 | Fill in a web form | 3 | IMPLEMENTED | Fill in this form using the information I provided. | One approved field at a time through the Chrome bridge; no multi-field fill. |
| 129 | Review a form before submission | 2 | NOT STARTED | Show me everything you entered before I submit it. |  |
| 130 | Download a public file | 2 | IMPLEMENTED | Download the PDF from this page. | "Save this page as PDF" only. |
| 131 | Research report with sources | 4 | NOT STARTED | Research this topic and create a detailed report with sources. |  |

## Calendar, tasks and productivity

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 132 | Today's schedule | 2 | BLOCKED | What's on my calendar today? | No calendar connector yet (needs Google/Microsoft sign-in and API approval). |
| 133 | Upcoming events | 2 | BLOCKED | What meetings do I have this week? | As 132. |
| 134 | Find free time | 3 | BLOCKED | When am I free tomorrow? | As 132. |
| 135 | Create a calendar event | 2 | BLOCKED | Schedule a meeting for Friday at 3 PM. | As 132. |
| 136 | Move a calendar event | 2 | BLOCKED | Move my meeting to 4 PM. | As 132. |
| 137 | Cancel a calendar event | 2 | BLOCKED | Cancel the meeting tomorrow. | As 132. |
| 138 | Add a location | 2 | BLOCKED | Add the office address to that meeting. | As 132. |
| 139 | Find a time for everyone | 3 | BLOCKED | Find a time when everyone is available. | As 132. |
| 140 | Check conflicts | 2 | BLOCKED | Do I have any overlapping events? | As 132. |
| 141 | Reminder at a clock time | 1 | VERIFIED | Remind me to study at 6 PM. / Θύμισέ μου να διαβάσω στις 6 το απόγευμα | Up to 24 hours ahead. A bare hour picks the next of morning or evening. Needs Talby running to notify. Evidence: tests/everyday-utilities.test.cjs, tests/timers.test.cjs |
| 142 | Recurring reminder | 2 | IMPLEMENTED | Remind me every Sunday to review my week. / Υπενθύμισέ μου κάθε Κυριακή να review my week | Daily, weekday or weekly reminders that fire while Talby is running; one missed while it was closed fires once when it starts. Evidence: tests/productivity.test.cjs |
| 143 | Create a task | 1 | IMPLEMENTED | Add finish the Talby design to my tasks. / Πρόσθεσε στις εργασίες μου finish the Talby design | A local task list on this computer. It doesn't sync with Microsoft To Do or Google Tasks yet. Evidence: tests/productivity.test.cjs |
| 144 | Task deadline | 2 | IMPLEMENTED | Set the deadline for next Wednesday. / Βάλε προθεσμία την επόμενη Τετάρτη | Applies to the last task mentioned unless a task is named. Understands weekdays, today/tomorrow, "in N days" and dates (day/month). Evidence: tests/productivity.test.cjs |
| 145 | Complete a task | 1 | IMPLEMENTED | Mark that task as finished. / Σημείωσε την εργασία ως ολοκληρωμένη | "That task" means the last task mentioned. Evidence: tests/productivity.test.cjs |
| 146 | Overdue tasks | 2 | IMPLEMENTED | Show me everything overdue. / Δείξε μου τις εκπρόθεσμες εργασίες | Local tasks only. Evidence: tests/productivity.test.cjs |
| 147 | Prioritize tasks | 2 | IMPLEMENTED | Which three tasks should I do first? / Ποιες εργασίες να κάνω πρώτα | Orders by a stated rule (overdue, then soonest deadline, then oldest added). It doesn't judge importance; the answer says so. Evidence: tests/productivity.test.cjs |
| 148 | Daily plan | 3 | IMPLEMENTED | Organize my day based on my calendar and task list. / Οργάνωσε τη μέρα μου | Uses your Talby tasks and repeating reminders only; calendar events are not included until a calendar is connected (the reply says so). The AI is told not to invent events. Quality not benchmarked. Evidence: tests/planning.test.cjs |
| 149 | Weekly plan | 3 | IMPLEMENTED | Create a realistic plan for next week. / Οργάνωσε την εβδομάδα μου | As #148, spread across the weekdays. Evidence: tests/planning.test.cjs |
| 150 | Focus session on a task | 2 | VERIFIED | Help me focus on this assignment for 40 minutes. | A labelled timer. Evidence: tests/everyday-utilities.test.cjs, tests/timers.test.cjs |
| 151 | Daily briefing | 3 | IMPLEMENTED | Give me a briefing of today's schedule, tasks, and important updates. / Πρωινή ενημέρωση | Date, weather for your saved place, overdue and due tasks, today’s reminders and running timers, built on this PC without AI. Calendar and email are listed as not connected. Live Windows check pending. Evidence: tests/planning.test.cjs |

## Email and communication

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 152 | Search email | 2 | BLOCKED | Find the latest email about the project. | No mail connector yet (Gmail/Outlook API approval needed). |
| 153 | Summarize a thread | 2 | BLOCKED | Summarize this conversation. | As 152. |
| 154 | Unanswered emails | 2 | BLOCKED | Show me emails I haven't replied to. | As 152. |
| 155 | Draft an email | 2 | IMPLEMENTED | Draft an email asking for an update. | Drafted as text in chat; no mail-client handoff. |
| 156 | Reply to an email | 2 | BLOCKED | Write a reply to the latest message. | As 152. |
| 157 | Prepare a forward | 2 | BLOCKED | Prepare this email to be forwarded. | As 152. |
| 158 | Label emails | 2 | BLOCKED | Label these messages as Talby Research. | As 152. |
| 159 | Tasks from emails | 3 | BLOCKED | Find all the things I need to do from my latest emails. | As 152. |
| 160 | Email briefing | 3 | BLOCKED | Summarize the important messages I received today. | As 152. |
| 161 | Draft an announcement | 2 | IMPLEMENTED | Write an announcement for this project update. / Γράψε μια ανακοίνωση για την ομάδα | Drafted in the chat, never sent. Quality not benchmarked. Evidence: tests/planning.test.cjs |
| 162 | Draft a Slack or Teams message | 2 | IMPLEMENTED | Prepare a message for the project channel. | Drafted as text; no Slack/Teams connector. |
| 163 | Search team channels | 3 | BLOCKED | Find the latest discussion about this issue. | No Slack/Teams connector. |
| 164 | Meeting summary from history | 3 | BLOCKED | Summarize the decisions made in our latest conversation. | As 163. |
| 165 | Prepare a message for approval before sending | 2 | PLANNED | Prepare this reply, let me review it, and then ask me before sending. | Talby never sends; needs a mail-client handoff. |

## Music, media and meetings

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 166 | Play or pause music | 1 | IMPLEMENTED | Pause my music. | Spotify via Windows media session ("Pause Spotify"); "Pause my music" asks which player. |
| 167 | Skip a track | 1 | IMPLEMENTED | Play the next song. | As 166. |
| 168 | What's playing | 1 | IMPLEMENTED | What's playing right now? / Τι παίζει τώρα; | Read from window titles: Spotify, VLC, and YouTube, Netflix, SoundCloud or Twitch when they're the active browser tab. Live Windows check pending. Evidence: tests/productivity.test.cjs |
| 169 | Music volume | 1 | IMPLEMENTED | Turn the music down. | Changes system volume, not the player's own volume. |
| 170 | Search for music | 2 | IMPLEMENTED | Find a playlist for studying. | "Find X in Spotify". |
| 171 | Control other media playback | 2 | IMPLEMENTED | Pause the video. / Παύσε το βίντεο | Presses the media keys; Windows doesn't confirm the result, so it reports a handoff. Songs and music keep the Spotify flow, or Talby asks which player. Live Windows check pending. Evidence: tests/productivity.test.cjs |
| 172 | Meeting briefing | 3 | BLOCKED | Prepare me for my next meeting using the relevant documents and messages. | Needs calendar and mail connectors. |
| 173 | Create meeting notes | 2 | IMPLEMENTED | Create a document for this meeting. / Write meeting notes for today's planning call as a Word document / Φτιάξε έγγραφο Word με σημειώσεις της σύσκεψης | The AI writes the notes from what you tell it or paste; Talby saves a real .docx (headings, lists, tables), reads it back and never overwrites. It does not join or record meetings. Live Windows check pending. Evidence: tests/deliverables.test.cjs |
| 174 | Summarize a transcript | 2 | IMPLEMENTED | Summarize this transcript and extract decisions. | Language model on pasted transcript; 8 KB local limit. |
| 175 | Meeting action items with owners | 3 | IMPLEMENTED | List every task and its assigned owner. | As 174. |

## Deliverables and agentic work

| # | Action | Level | Status | Example | Notes |
|---|---|---|---|---|---|
| 176 | Professional document | 3 | IMPLEMENTED | Create a polished document using these notes. / Φτιάξε ένα επαγγελματικό έγγραφο Word για την ανακύκλωση | Word (.docx) built on this PC from the AI's answer, with headings, lists and tables. Saved to a connected folder or through a Save dialog, read back to confirm, never overwriting. Opened with LibreOffice in testing; live Word check pending. Evidence: tests/deliverables.test.cjs |
| 177 | Create a spreadsheet | 3 | IMPLEMENTED | Turn this information into a structured spreadsheet. / Turn sales.csv into an Excel spreadsheet / Φτιάξε υπολογιστικό φύλλο από το sales.csv | From a CSV/TSV in a connected folder Talby builds the .xlsx itself (no AI). From a description, the AI writes the table and Talby saves it. New file only, read back to confirm. Live Excel check pending. Evidence: tests/deliverables.test.cjs |
| 178 | Spreadsheet with formulas | 3 | IMPLEMENTED | Build a spreadsheet with working formulas and summary metrics. | Total, Average, Min and Max rows use real SUM/AVERAGE/MIN/MAX formulas. Only a safe set of functions and plain cell references is written as formulas; links, web calls, DDE and other sheets are refused. Formulas computed correctly in LibreOffice; live Excel check pending. Evidence: tests/deliverables.test.cjs |
| 179 | Analyze spreadsheet data | 3 | IMPLEMENTED | Analyze this spreadsheet and identify important patterns. | CSV/TSV totals and folder reports; Excel read-only text. |
| 180 | Charts from data | 3 | IMPLEMENTED | Make a chart from sales.csv / Create a chart of expenses.csv / Φτιάξε γράφημα από το sales.csv | Bar chart from a CSV/TSV in a connected folder: a label column and up to 3 numeric columns, at most 24 bars, saved as a new PNG beside the file. Without a named data file Talby asks for one and never invents numbers. Rendering verified in Electron; live Windows check pending. Evidence: tests/deliverables.test.cjs, scripts/electron-image-check.cjs |
| 181 | Create a presentation | 3 | IMPLEMENTED | Turn this research into a professional presentation. / Create a presentation about whales / Φτιάξε παρουσίαση για την ανακύκλωση | PowerPoint (.pptx) with a Talby-styled cover and one slide per section, built on this PC from the AI's outline. No images or speaker notes yet. Opened in LibreOffice; live PowerPoint check pending. Evidence: tests/deliverables.test.cjs |
| 182 | Project roadmap | 3 | IMPLEMENTED | Create a roadmap for this project. / Φτιάξε μου ένα χρονοδιάγραμμα για το έργο | Drafted as text in the chat (not a Gantt chart or file). Describe the project or ask about a file first. Quality not benchmarked. Evidence: tests/planning.test.cjs |
| 183 | Notes into a project plan | 3 | IMPLEMENTED | Convert these notes into tasks, owners, milestones, and dependencies. | Language model on pasted notes; no structured file. |
| 184 | Market research report | 4 | NOT STARTED | Research this market and produce a detailed report with evidence. |  |
| 185 | Brief from multiple files | 3 | IMPLEMENTED | Use these documents to create one consolidated project brief. | Folder brief: up to eight notes into a cited PDF. |
| 186 | Workflow across applications | 4 | NOT STARTED | Review these project documents, update the project task list, and prepare a status report. |  |
| 187 | Multi-step browser workflow | 4 | NOT STARTED | Research these options, compare them, and prepare the final information in a document. |  |
| 188 | Parallel subtasks | 4 | NOT STARTED | Research the competitors, analyze the market, and prepare the presentation as separate workstreams. |  |
| 189 | Recurring scheduled task | 4 | IMPLEMENTED | Every Monday at 9, give me my briefing / Every weekday at 8am: plan my day / Every Monday, review the project updates and prepare a weekly report. / Κάθε πρωί στις 8 πρωινή ενημέρωση | Runs only requests that change nothing (briefings, weather, plans, questions and summaries), checked when saved and again before each run; anything that would delete, move, send or buy is refused. Runs while Talby is open and idle; a run more than 3 hours late is skipped. Up to 30. The AI has no access to project files unless you name a document. Live Windows check pending. Evidence: tests/scheduled.test.cjs |
| 190 | Monitor a topic | 4 | IMPLEMENTED | Watch https://example.com/prices and tell me when it changes / Παρακολούθησε τη σελίδα https://example.com/prices | Watches one web page you name (hourly or daily, 20-second limit, 3 MB cap) and notifies you when its text changes, quoting new sentences. Watching a whole topic across the web is not supported; Talby says so and offers a page watch. Up to 20 pages, while Talby is open. Live Windows check pending. Evidence: tests/scheduled.test.cjs |
