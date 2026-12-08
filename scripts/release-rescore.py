"""Apply evidence-backed status changes to the release register and rewrite the CSV and MD.
Usage: python3 rescore.py CSV MD BUILD_LABEL [BASELINE_CSV]"""
import csv,sys,collections,datetime
CSV,MD,LABEL=sys.argv[1:4]
BASE=sys.argv[4] if len(sys.argv)>4 else None  # optional earlier CSV to list status changes against
OVR={ # id: (status, evidence)
 'PKG-001':('Verified','PC r6.4: npm run dist built Talby-Setup (217 MB) with Start menu entry and uninstaller; installed and opened on Mike\'s PC'),
 'PKG-004':('Implemented','src/core/updater.cjs: Ed25519-signed latest.json, SHA-512 check twice, newer versions only; tests/updater.test.cjs (10). Off until owner key and https feed (A-7, B-6)'),
 'OPS-006':('Implemented','r6.7 speed patch (src/core/latency.cjs, Intelligence > Speed); CI 1 Dec: scripts/measure-windows-latency.cjs measures real helper, PowerShell and open-app timings on windows-latest every PR, and installed-check budgets dashboard-ready time (0.6-1.0 s measured). See SPEED_REPORT.md. PC numbers still to come'),
 'CAT-A019':('Implemented','registry: IMPLEMENTED; CI 1 Dec: the production WindowsApps opens Notepad (0.2-0.5 s), Edge (1.0-2.7 s) and Chrome (1.8-6.2 s) with the window confirmed on windows-latest. Not yet by spoken or typed command in EN and EL'),
 'PKG-006':('Implemented','scripts/nsis/installer.nsh uninstall note says data was kept and where; deleteAppDataOnUninstall false; tests/installer-uninstall-note.test.cjs (r6.7). Needs Windows uninstall run'),
 'OPS-001':('Implemented','About > Send feedback: redacted preview, copy/save/email to librys2026@gmail.com; tests/feedback-and-packaging.test.cjs; UI check'),
 'UX-008':('Implemented','r6.6 ui-states patch: empty, loading, error and offline states; scripts/ui-states-check.cjs 3/3'),
 'UX-011':('Implemented','r6.6 removed leftover placeholder copy; UI check 35/35 on r6.7. Needs a final read-through on the PC'),
 'VOICE-013':('Implemented','r6.2 voice patch: headset change recovery with tests. Needs a real unplug test on the PC'),
 'WIN-003':('Implemented','scripts/electron-dpi-check.cjs: real app at 125/150/200% scaling, 27/27 on r6.7 (simulated display). Needs a real high-DPI laptop'),
 'WEB-005':('Implemented','server/backup.cjs restore: verifies backup and copy first, keeps the live db as .before-restore-<time>; tests/gateway-restore-drill.test.cjs (2). Needs a drill on the hosted gateway'),
 'PRIV-001':('In progress','docs/release/PRIVACY_POLICY_DRAFT.md written (contact librys2026@gmail.com). Needs controller (PRIV-005), legal review (B-7) and publishing'),
 'PRIV-002':('In progress','docs/release/TERMS_OF_USE_DRAFT.md written. Needs legal owner, review (B-7) and publishing'),
 'SEC-010':('Implemented','Reviewed r6.8: the desktop app writes no log files (stderr only); the gateway logs fixed event codes and error categories. tests/log-hygiene.test.cjs fails if any console call names tokens, prompts, messages, transcripts or emails, or if a log file is opened'),
 'SEC-012':('Implemented','docs/release/GATEWAY_ASVS_L1_SELF_ASSESSMENT.md: no level 1 code gaps; 4 deployment checks wait for B-3. tests/gateway-auth.test.cjs (6), tests/gateway-security-headers.test.cjs (4). Self-assessment only: SEC-013 outside review still open'),
 'REPO-002':('Implemented','SOURCE_MANIFEST.json regenerated for every build, r6.9 included (0 mismatched); scripts/benchmark/build-hash.cjs'),
 'REPO-003':('Verified','CONN 1 Dec: private GitHub repository Michalis21/talby-project (r7.3 onward, every change by pull request) plus every build zip, patch and SHA256 in project files'),
 'REPO-001':('Implemented','Repository Michalis21/talby-project holds the full tree; public since 2 Dec 2026 so cloud tests are free and unlimited (all rights reserved, no licence file, no secrets in history). Rulesets are free for public repositories, so the owner can now protect main in Settings → Rules (A-1); until then main changes only by pull request with green CI.'),
 'REPO-004':('Blocked','Secret scanning and push protection on private repositories need the paid GitHub Secret Protection add-on. CI runs npm audit; REPO-005 grep stays the guard'),
 'REPO-007':('Verified','CI 1 Dec: restored scripts/check.cjs, preview.cjs, seal-*.cjs, release-acceptance.cjs, server/admin, docs/release-1.0, browser extension files (byte-exact to src/browser-resources.json) and tests/fixtures/desktop/WindowFixture.cs; the zip-only failures are gone'),
 'REPO-010':('Verified','CI 1 Dec: .github/workflows/ci.yml green on main (Linux engine/gateway/audio, Linux rendered UI and Electron, windows-latest helpers + full suite); stale C# helpers are rebuilt and committed by the Windows job'),
 'CORE-001':('Verified','CI windows-latest 1 Dec: 765/765, 0 skipped (every Windows-only test); Linux 748 pass, 17 Windows-only skips; PC 635/636 (r5.1)'),
 'WIN-008':('Verified','CI 1 Dec (installer.yml): the NSIS build installed silently on a clean windows-latest account; first normal start creates the standard profile in 0.3 s and keeps running; the installed app passes the native smoke 157/157 on a fresh profile'),
 'WIN-001':('Verified','CI 1 Dec (installer.yml): with the installed app running, a second launch hands over and exits in 0.3 s while the first keeps running'),
 'WIN-005':('Verified','CI 1 Dec (installer.yml): installed app quits fully in 0.36-0.40 s through requestQuit, the same function the tray and File menu Quit call (quitFromMenu); the tray click itself is not automated'),
 'PKG-001':('Verified','PC r6.4: npm run dist built Talby-Setup (217 MB) and installed on Mike\'s PC; CI 1 Dec: unsigned NSIS build installs silently on a clean account with Start menu and desktop shortcuts and an uninstaller (installer.yml)'),
 'PKG-006':('Implemented','CI 1 Dec: silent uninstall removes the app and both shortcuts and keeps talby.json (installer.yml). The note explaining where data was kept (scripts/nsis/installer.nsh) shows only in an interactive uninstall, which is not automated'),
 'WIN-009':('Verified','CI 1 Dec: full suite 766/766 on windows-2022 (Windows Server 2022, build 20348, the Windows 10 21H2 code base) after every merge, besides windows-latest; supported: Windows 10 22H2 and Windows 11, 64-bit, stated in KNOWN_LIMITATIONS.md'),
 'CAT-A020':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window; Notepad closes normally and a separate read finds no window left'),
 'CAT-A021':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window'),
 'CAT-A022':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window'),
 'CAT-A023':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window'),
 'CAT-A024':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window'),
 'CAT-A027':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): the catalogue phrase goes through the real parser, window-control executor and TalbySystemHost on windows-latest, and Windows reads the state back; passed in English and Greek on a real Notepad window; lists app names only, never window titles'),
 'CAT-A030':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): "Do I have Notepad?" and "Έχω το Notepad;" read the real Start menu and Windows folders'),
 'CAT-A031':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): English and Greek requests open exactly ms-settings: through the production executor'),
 'CAT-A040':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): switches the layout of the app in front (Notepad) to English (US) and Windows confirms it; a layout that is not installed gets the Win + Space hint'),
 'CAT-A050':('Verified','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): stopwatch starts and reads 0:01 after a second'),
 'CAT-A032':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): with no speaker on the runner Talby says "No speakers or headphones are active" and claims no level; tests/system-controls.test.cjs covers the read-back. Needs a PC with speakers'),
 'CAT-A033':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): honest "no speakers" answer on the runner; needs a PC with speakers'),
 'CAT-A034':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): honest "this display doesn\'t let Windows change its brightness" on the runner; needs a laptop screen'),
 'CAT-A039':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): "This computer has no battery. It is running on mains power." matches Windows on the runner; needs a laptop for the battery level'),
 'CAT-A035':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): opens exactly ms-settings:network-wifi and says Talby cannot flip the switch itself yet'),
 'CAT-A036':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): opens exactly ms-settings:bluetooth and says Talby cannot flip the switch itself yet'),
 'CAT-A037':('Implemented','CI 1 Dec (native-smoke.yml, scripts/live-actions-check.cjs): opens exactly ms-settings:nightlight and says Talby cannot flip the switch itself yet'),
 'ACT-002':('In progress','32 of 190 actions verified (capabilities/registry.json); scripts/live-actions-check.cjs runs 39 live checks on Windows per PR (EN and EL), including research with real Wikipedia sources and Open-Meteo forecasts. Hardware-bound controls (volume, brightness, battery, radios) need the PC test A-3'),
 'CAT-A092':('Implemented','src/core/screen-text.cjs (PR #10): "Read the text on my screen / in this screenshot" with the OCR engine built into Windows, offline, no AI, capture deleted before the answer; tests/screen-text.test.cjs incl. real Windows OCR of rendered text on windows-latest (CI 1 Dec). Needs a run in the installed app'),
 'CAT-A091':('Implemented','src/core/screen-text.cjs (PR #10): "Find the screenshot that says ..." searches the text of the 60 newest screenshots, cached per unchanged file; tests/screen-text.test.cjs. Finds a logo by its text only'),
 'ACT-007':('Implemented','A091 and A092 implemented with Windows OCR on this PC (src/core/screen-text.cjs, tests/screen-text.test.cjs, real OCR test on windows-latest)'),
 'CAT-A046':('Verified','Live on Windows CI: "What is the weather in Athens today?" answers from Open-Meteo in under 1 s (scripts/live-actions-check.cjs); tests/productivity.test.cjs'),
 'CAT-A047':('Verified','Live on Windows CI: "Will it rain in London tomorrow afternoon?" answers with the hourly chance of rain (scripts/live-actions-check.cjs)'),
 'CAT-A057':('Verified','src/core/quick-notes.cjs: dated line in Documents\\Talby notes.md, read back; the real app saves and reads a note on a fresh Windows profile (native-smoke.yml); tests/quick-notes.test.cjs'),
 'CAT-A124':('Verified','src/core/research.cjs (PR #15): fact-check mode cites Wikipedia sources and asks your own AI for a Supported/Not supported/Unclear verdict; live on Windows CI (scripts/live-actions-check.cjs). Wikipedia only, no news'),
 'CAT-A125':('Verified','src/core/research.cjs (PR #15): several cited Wikipedia sources per brief, written by your own AI (free cloud or on-device); live on Windows CI'),
 'CAT-A126':('Verified','src/core/research.cjs (PR #15): brief with [n] citations and source links; live on Windows CI, 4 sources in under 1 s'),
 'CAT-A109':('Verified','Write mode rewrite in place (PR #17): Talby copies the selection, your own AI rewrites it, and Talby types it over it; refused in terminals and password fields. Live on Windows CI in real Notepad with read-back, terminal refusal checked (scripts/live-actions-check.cjs)'),
 'CAT-A111':('Implemented','Write mode “save this as my writing style”: a 60-word description from a 30+ word sample, kept in settings without the sample, shown in Settings with Forget; shapes later writing and rewrites, never corrections (tests/write-mode.test.cjs)'),
 'CAT-A110':('Verified','Voice corrections (PR #19): "scratch that", "delete/replace the last sentence or word" change only text Talby typed in that window, after reading it back; live on Windows CI in real Notepad ("Hi Anna. I will be late to the call.")'),
 'CAT-A131':('Verified','Research report (PR #20): up to six Wikipedia sources, AI-written sections with [n] citations, saved as a new Markdown file in Documents\\Talby reports and read back; live check added (tests/research.test.cjs)'),
 'CAT-A029':('Implemented','src/core/site-finder.cjs (PR #21): reads Chrome, Edge and Brave bookmarks locally, ranks by purpose (projects, email, code, learning…) and words, opens only a clear fit, otherwise lists or suggests; tests/site-finder.test.cjs'),
 'CAT-A120':('Implemented','src/core/site-finder.cjs (PR #22): "find my saved design references" lists matching Chrome, Edge and Brave bookmarks by title, site and folder, read locally; opens nothing (tests/site-finder.test.cjs)'),
 'CAT-A115':('Implemented','Page questions (src/core/browser-source.cjs ask mode): answers from the shared Chrome tab only, with title and address as source; on-device AI first, free cloud otherwise, private pages on-device only; key-line fallback without AI (tests/page-questions.test.cjs)'),
 'CAT-A116':('Implemented','Same page-question path; the prompt requires prices, dates and numbers quoted exactly as the page writes them, or "The page doesn\'t say" (tests/page-questions.test.cjs)'),
 'CAT-A123':('Implemented','"Read this article and …" goes to the page-question path with the article as the only source (tests/page-questions.test.cjs)'),
 'CAT-A119':('Implemented','History search (src/core/browser-history.cjs): reads a private copy of Chrome, Edge and Brave history with SQLite, understands remembered times, opens one clear match or lists links; real-app smoke reads a fixture History in Electron (tests/browser-history.test.cjs)'),
 'CAT-A019':('Verified','Live Windows check on CI (scripts/live-actions-check.cjs, PR #25): “Open Chrome.” through the production launcher; a separate helper read lists the Chrome window'),
 'CAT-A028':('Verified','Live Windows check on CI (PR #25): “Open YouTube in Chrome.”; Windows read back the window title “YouTube - Google Chrome”'),
 'CAT-A117':('Implemented','Compare open pages (browser-capture mode compare): pins every open Talby Chrome page, reads each, your AI writes one line per aspect with sources; private pages on-device only (tests/compare-pages.test.cjs)'),
 'CAT-A118':('Implemented','Summarize all open tabs (mode tabs): one or two sentences per page with sources; key-line fallback without AI (tests/compare-pages.test.cjs)'),
 'CAT-A127':('Implemented','"Compare these companies by features, pricing and limitations" compares the open pages by exactly those aspects (tests/compare-pages.test.cjs)'),
 'CAT-A165':('Implemented','Reviewed drafts in Write mode (src/core/write-mode.cjs reviewRequest): the draft is shown with one Type it in action and typed into the original window only when chosen; never sent (tests/write-mode.test.cjs, tests/pill-presenter.test.cjs)'),
 'CAT-A113':('Implemented','Open the top result (src/core/search-open.cjs): “search X and open the first result”, “open the first YouTube video for X”, “I’m feeling lucky” and a bare “open the first result” after a recent search go straight to the top result through DuckDuckGo’s fixed forwarding address; Maps, Images and News stay ordinary searches (tests/search-open.test.cjs)'),
 'CAT-A121':('Implemented','Tab tools for Talby Chrome (src/core/tab-tools.cjs): tidy, duplicates, close by name, close others, switch; exact tabs in the review, pinned, Chrome tab list read back, last tab never closed (tests/tab-tools.test.cjs)'),
 'CAT-A129':('Implemented','Form review (src/core/form-review.cjs): “show me everything you entered before I submit” reads the focused form on the Talby Chrome page through the sealed page inspector, lists each field, flags empty required fields and the page’s own validation messages, keeps password/card/code values on the page, and never submits; checked on a real page in Chrome by scripts/form-review-dom-check.cjs (tests/form-review.test.cjs)'),
 'CAT-A006':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Pause what you’re doing.” said while a two-step workflow runs pauses it after the first verified timer and keeps the second unsent (src/core/session-controls.cjs, tests/session-controls.test.cjs)'),
 'CAT-A007':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): a bare “Continue.” resumes the paused workflow from its checkpoint and completes the second timer exactly once; with nothing paused it stays a media key'),
 'CAT-A011':('Implemented','“Let me type this”, “switch to typing”, “θα το γράψω” stop listening, bring Talby forward and focus the box (previously “switch to typing” tried to focus a window named “typing”) (tests/session-controls.test.cjs)'),
 'CAT-A016':('Implemented','“Keep listening for my next instruction”, “one more thing”, “keep the mic on” open the microphone for the next request (tests/session-controls.test.cjs)'),
 'CAT-A081':('Verified','Electron 44+ made the clipboard promise-based; Talby now reads it through one async wrapper (src/core/clipboard-io.cjs). The native smoke copies text and “What is currently copied?” reads it back.'),
 'CAT-A082':('Verified','The native smoke turns on clipboard history, copies two items on the real clipboard and “Find the link I copied earlier” puts the link back.'),
 'CAT-A083':('Verified','The native smoke restores the previous copied item with “Copy the previous text I copied” and reads it back from the real clipboard.'),
 'CAT-A085':('Verified','“Convert the copied text to uppercase” (and “Make the copied text uppercase”) changes the real clipboard and “Undo the clipboard change” restores it, checked in the native smoke.'),
 'CAT-A067':('Verified','“Create a text file called meeting notes” and “a note called … that says …” make a new plain text file in a connected folder: exclusive create, “(2)” instead of replacing, read back, undo to the Recycle Bin (tests/new-text-file.test.cjs); the native smoke creates one by voice-style command and reads the bytes back.'),
 'CAT-A025':('Verified','Real app on a fresh Windows profile (src/dev/desktop-smoke.cjs): “Put this window on the left.” moves the actual opted-in foreground window to the left half; Talby reads the rectangle back and the fixture process reads its own bounds independently'),
 'CAT-A026':('Verified','Real app on a fresh Windows profile (src/dev/desktop-smoke.cjs): “Put this window on the right.” moves the same window to the right half; the fixture reads back a larger x with the same width and top'),
 'CAT-A049':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Set one timer for 10 minutes and another for 25.” creates both real timers, read back from Talby’s timer store as 10 and 25 minutes left'),
 'CAT-A058':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Save the copied text as my email intro snippet.” stores the real Windows clipboard text, and “Paste my email intro snippet” puts it back on the clipboard, read back'),
 'CAT-A008':('Verified','Native smoke: after a local answer, “Repeat that” shows exactly the same answer again.'),
 'CAT-A013':('Verified','Native smoke: “Speak slower” saves 0.75× to the profile on disk and “Speak faster” restores 1×.'),
 'CAT-A018':('Verified','Native smoke: “Set a timer for 5 minutes” then “Actually, make it 10 minutes” creates the corrected 10-minute timer.'),
 'VOICE-001':('Verified','The native smoke measures the real pill on Windows: from the shortcut activation to the pill showing it is preparing to listen, under 150 ms (time recorded in the smoke report observations as push-to-talk-feedback).'),
 'CAT-A142':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Remind me every Sunday to review my week” saves a weekly reminder whose next time is a Sunday, and the reply says “review your week”'),
 'CAT-A143':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Add finish the Talby design to my tasks” saves the task'),
 'CAT-A144':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Set the deadline for next Wednesday” saves a Wednesday due date on the task just added'),
 'CAT-A145':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Mark that task as finished” marks the task just added as done'),
 'CAT-A146':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Show me everything overdue” answers from the saved tasks'),
 'CAT-A147':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Which three tasks should I do first?” puts the task with a deadline first'),
 'CAT-A189':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), read back from the saved profile: “Every Monday at 9, give me my briefing” saves a schedule whose next run is Monday 09:00, and “Stop my briefing schedule” (new r7.3) stops it'),
 'CAT-A059':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Find my meeting notes” finds meeting notes.txt by name'),
 'CAT-A060':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “List the CSV files in Smoke Project” lists report.csv and nothing of another type (CSV, text and ZIP types added r7.3)'),
 'CAT-A061':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Show me the files I edited today” lists the file written moments earlier'),
 'CAT-A062':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Find the document that mentions Agenda first” finds the file by what it says'),
 'CAT-A066':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Create a folder called Talby Research” makes the real folder'),
 'CAT-A068':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Rename meeting notes.txt to Agenda” renames it and keeps the extension and contents'),
 'CAT-A069':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Copy report.csv to Talby Research” makes a byte-identical copy and keeps the original'),
 'CAT-A070':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Move Agenda.txt into Talby Research” moves it with its contents'),
 'CAT-A073':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Find duplicate documents” lists report.csv and its copy and deletes nothing'),
 'CAT-A074':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Compress the Talby Research folder into a ZIP file” writes a checked ZIP of both files'),
 'CAT-A075':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder with organize access, every result read back from disk: “Extract Talby Research.zip” unpacks into a new folder without replacing anything, contents match'),
 'SEC-013':('In progress','Free route r7.3 (#41): CodeQL security-extended for JavaScript, the C# helpers and the workflows runs on every PR, on main and weekly (.github/workflows/codeql.yml, first scan green). Dependabot opens weekly npm and monthly Actions updates. SECURITY.md gives private reporting to librys2026@gmail.com or GitHub. An outside human review is still wanted before broad launch'),
 'CAT-A011':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Let me type this” brings the Talby window forward with the cursor in the typing box (document.activeElement is the command field)'),
 'CAT-A014':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Use a female voice” picks and saves an installed female Windows voice (Microsoft Zira of 3 voices on windows-latest), read back from the saved profile'),
 'CAT-A012':('Implemented','tests/speech-output.test.cjs. Real app on windows-latest (no audio output): “Read that aloud” honestly says Windows didn’t start speaking instead of claiming it is reading. Needs a PC with speakers to verify speech itself'),
 'CAT-A076':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder, the new file decoded again from disk with Windows image code: “Convert logo.png to JPG” writes a real JPEG of the same 1200×600 size and leaves the PNG untouched'),
 'CAT-A077':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder, the new file decoded again from disk with Windows image code: “Resize logo.png to 800 pixels wide” writes an 800×400 copy'),
 'CAT-A078':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder, the new file decoded again from disk with Windows image code: “Rotate logo.png 90 degrees to the right” writes a 600×1200 copy'),
 'CAT-A180':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder, the new file decoded again from disk with Windows image code: “Make a chart from report.csv” saves a chart PNG of at least 600×300 beside the table'),
 'CAT-A071':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder: “Sort Holiday by type” previews, files pictures, documents and PDFs into folders on “Go ahead”, and undo leaves the folder exactly as it was, including removing the folders it made (r7.3)'),
 'CAT-A072':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder: “Number the photos in Holiday” previews without changing anything, renames to Holiday 001/002 on “Go ahead”, and undo restores the names'),
 'CAT-A084':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Save this copied text to my notes” adds the real clipboard text as a dated line in the notes file, read back from disk'),
 'CAT-A088':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Keep this link in my saved clipboard items” saves the copied link from clipboard history as a pinned snippet, read back from the saved profile'),
 'CAT-A089':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Take a screenshot” saves a PNG in Pictures\\Screenshots that opens at the screen size'),
 'CAT-A090':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Capture only Notepad” saves a PNG of just the Notepad window (smaller than the screen)'),
 'CAT-A063':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder: “Open readme.txt” opens the real file and a Notepad window showing it appears'),
 'CAT-A065':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder: “Show readme.txt in its folder” opens a File Explorer window at the connected folder'),
 'CAT-A177':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test), on a connected folder: “Turn report.csv into an Excel spreadsheet” saves a new .xlsx whose rows and SUM formulas are read back, and the CSV is unchanged'),
 'CAT-A039':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “How much battery do I have?” answers from Windows’ own power status; laptop wording is unit-tested'),
 'CAT-A190':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Watch <page> and tell me when it changes” saves the watch, the scheduler fetches a baseline, a real change on the page is reported with the new sentence quoted, and “Stop watching” removes it'),
 'CAT-A054':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “What does ephemeral mean?” answers from Wiktionary in under 5 seconds with the source, no AI needed; unit tests cover missing entries, no internet and the AI fallback'),
 'CAT-A151':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Give me my daily briefing” builds today’s briefing from the saved tasks on this PC without AI, leaves out finished tasks and says calendar and email aren’t connected'),
 'CAT-A119':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Find the website I visited last week about Electron” reads a Chrome History database through the packaged app’s node:sqlite and lists only the matching pages'),
 'CAT-A120':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Find my saved design references” searches Chrome bookmarks including folder names and opens nothing'),
 'CAT-A184':('Verified','Real app on a fresh Windows profile (src/main.cjs --smoke-test): “Research the electric scooter market and produce a detailed report with evidence” saves a cited Markdown report from live Wikipedia sources; no paid market data'),
 'CAT-A010':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Make it more formal” after a drafted message answered correctly in 6.0 s on the CI processor'),
 'CAT-A055':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Translate “good morning, how are you” into German” answered correctly in 2.3 s on the CI processor'),
 'CAT-A086':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Translate the copied text into English” (from Greek) answered correctly in 3.3 s on the CI processor'),
 'CAT-A087':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Summarize what I just copied” answered correctly in 6.9 s on the CI processor'),
 'CAT-A094':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Fix the grammar in what I copied” answered correctly in 2.6 s on the CI processor'),
 'CAT-A095':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Make what I copied more professional” answered correctly in 4.3 s on the CI processor'),
 'CAT-A096':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Make the copied text shorter” answered correctly in 6.4 s on the CI processor'),
 'CAT-A100':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Turn what I copied into bullet points” answered correctly in 5.2 s on the CI processor'),
 'CAT-A101':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Find all the tasks in what I copied” answered correctly in 4.1 s on the CI processor'),
 'CAT-A106':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Write a quick message explaining that I will be late” answered correctly in 7.8 s after #60 (was 39.8 s) on the CI processor'),
 'CAT-A148':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Plan my day” with saved tasks answered correctly in 18.5 s on the CI processor'),
 'AUTH-001':('Verified','Owner confirmed a live Google sign-in through Firebase works end to end on the PC (2 Dec 2026, project chat)'),
 'CAT-A005':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Cancel that.” stopped a long answer in 0.0 s with no completed answer kept, and the next request answered (#61)'),
 'CAT-A097':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Expand what I copied into a detailed explanation” answered correctly in 16.0 s on the CI processor (#63)'),
 'CAT-A098':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Make what I copied friendlier” answered correctly in 5.4 s on the CI processor (#63)'),
 'CAT-A099':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Explain what I copied in simple words” answered correctly in 8.5 s on the CI processor (#63)'),
 'CAT-A102':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Give what I copied a better title” answered correctly in 4.7 s on the CI processor (#63)'),
 'CAT-A105':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Write an email asking for more information about the pricing” answered correctly in 17.9 s on the CI processor (#63)'),
 'CAT-A107':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Write a professional LinkedIn announcement” answered correctly in 21.1 s on the CI processor (#63)'),
 'CAT-A108':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Create an outline for a presentation about remote work” answered correctly in 45.8 s on the CI processor (#63)'),
 'CAT-A174':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “Summarize the transcript I copied and extract the decisions” named the decision in 8.0 s on the CI processor (#63)'),
 'CAT-A175':('Verified','Real app on a fresh Windows profile with the shipped on-device model (.github/workflows/ai-smoke.yml, src/main.cjs --smoke-test): “List every task and its assigned owner in what I copied” paired each owner with a task in 9.3 s on the CI processor (#63)'),
}
NEW=[
 ('PKG-011','Installer, signing & updates','Installer download is small enough: the speech model downloads on first voice use instead of shipping inside','P1','Not required','Verified','PC r6.4: installer 217 MB, portable 192 MB (speech model removed from extraResources); dist:offline keeps a full build','','Installer under 250 MB','Abandoned downloads'),
 ('PKG-009','Installer, signing & updates','Installed Talby finds an existing profile and offers to use it with a backup and no data loss','P0','Not required','Implemented','src/core/profile-location.cjs; tests/profile-location.test.cjs (5); UI checks. Needs Mike to switch to D:\\Talby-dev\\current\\profile on the PC','','Existing conversations and memory open in the installed app','Lost user data on upgrade'),
 ('PKG-010','Installer, signing & updates','Second launch of the portable exe hands off to the running copy instead of extracting again','P1','Not required','Implemented','scripts/nsis/portable-handoff.nsh, src/core/portable-instance.cjs, tests/portable-handoff.test.cjs; template validated by electron-builder','','Second launch focuses the open window','Two copies on one profile'),
 ('VOICE-017','Voice & speech','First speech model download shows progress, resumes, retries, checks disk space and explains failures','P0','Not required','Implemented','audio/install_model.py resume + reason codes; StandardSpeech retries; tests/standard-speech.test.cjs, audio/tests/test_install_model_resume.py (6). Needs a real first-run download on the PC','','Plain progress and recovery on a dropped connection','First-run abandonment'),
 ('OPS-006','Operations & support','Real response timings visible so slow steps can be found','P1','Not required','Implemented','r6.7 speed patch: src/core/latency.cjs, Intelligence > Speed, scripts/measure-latency.cjs, tests/latency.test.cjs. Needs PC numbers','','Timings shown for the main request types','Slow app nobody can diagnose'),
]
rows=list(csv.DictReader(open(CSV,encoding='utf-8')))
fields=list(rows[0].keys())
byid={r['ID']:r for r in rows}
changed=[]
for i,(st,ev) in OVR.items():
    r=byid[i]
    if r['Status']!=st or r['Evidence']!=ev: changed.append((i,r['Status'],st)); r['Status'],r['Evidence']=st,ev
for n in NEW:
    if n[0] not in byid:
        r=dict(zip(fields,n)); rows.append(r); byid[n[0]]=r; changed.append((n[0],'new',r['Status']))
if BASE:
    old={r['ID']:r['Status'] for r in csv.DictReader(open(BASE,encoding='utf-8'))}
    changed=[(r['ID'],old.get(r['ID'],'new'),r['Status']) for r in rows if old.get(r['ID'])!=r['Status']]
with open(CSV,'w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=fields); w.writeheader(); w.writerows(rows)
ST=['Verified','Implemented','In progress','Not started','Blocked']
W={'Verified':1.0,'Implemented':0.7,'In progress':0.3,'Not started':0,'Blocked':0}
cnt=collections.Counter(r['Status'] for r in rows)
def proven(rs):
  v=sum(1 for r in rs if r["Status"]=="Verified");return f'{round(100*v/len(rs)) if rs else 0}% ({v} of {len(rs)})'
def own(rs):return [r for r in rs if r["Status"]!="Blocked" and r["ID"] not in ("PRIV-001","PRIV-002")]
def score(rs): return round(100*sum(W[r['Status']] for r in rs)/len(rs))
p0=[r for r in rows if r['Priority']=='P0']
lines=['# Talby release-readiness master register','',
f'Single source of truth for release readiness. Re-scored {datetime.date.today():%d %B %Y} against {LABEL}. The CSV next to this file holds the same rows for sorting.','',
f'**{len(rows)} items.** '+', '.join(f'{s}: {cnt[s]}' for s in ST)+'.','',
f'**Readiness score:** {score(rows)}% overall, {score(p0)}% for P0 (Verified counts 1, Implemented 0.7, In progress 0.3, Not started and Blocked 0). **Open P0 items:** {sum(1 for r in p0 if r["Status"]!="Verified")}, of which Blocked {sum(1 for r in p0 if r["Status"]=="Blocked")} (owner or guardian actions).','',
f'**Proven (Verified only):** {proven(rows)} overall, {proven(p0)} for P0. **Proven, leaving out owner decisions** (Blocked rows and the legal-review rows PRIV-001 and PRIV-002): {proven(own(rows))} overall, {proven(own(p0))} for P0.','',
'| Priority | '+' | '.join(ST)+' |','|---|'+'---|'*len(ST)]
for p in ['P0','P1','P2']:
    c=collections.Counter(r['Status'] for r in rows if r['Priority']==p); lines.append(f'| {p} | '+' | '.join(str(c[s]) for s in ST)+' |')
lines+=['','Evidence keys: **T** = cloud Linux tests; **PC** = Windows run on Mike\'s PC; **CS** = CURRENT_STATE.md measurements; **CONN** = connector checks; **CI** = GitHub Actions run (Linux or windows-latest). "Verified" always names its evidence. "Implemented" means code and automated tests exist but no live Windows evidence yet.','',
'Gate rule: no P0 may be open at publish. P0 items that are **Blocked** are listed with their owner action in OWNER_GUARDIAN_ACTIONS.md.','',
f'## Changes in this re-score ({LABEL})','']+[f'- {i}: {a} → {b}' for i,a,b in changed]+['']
cats=[]
for r in rows:
    if r['Category'] not in cats: cats.append(r['Category'])
esc=lambda s:(s or '').replace('|','\\|').replace('\n',' ')
for c in cats:
    lines+=['',f'## {c}','','| ID | Requirement | Pri | Status | Evidence | Dependency | Acceptance | Risk |','|---|---|---|---|---|---|---|---|']
    for r in rows:
        if r['Category']==c: lines.append('| '+' | '.join(esc(r[k]) for k in ['ID','Requirement','Priority','Status','Evidence','Dependency','Acceptance','Risk'])+' |')
open(MD,'w',encoding='utf-8').write('\n'.join(lines)+'\n')
print(len(rows),dict(cnt),'overall',score(rows),'P0',score(p0),'changed',len(changed))
