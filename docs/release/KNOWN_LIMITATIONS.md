# Known limitations (user facing draft)

- "Hey Talby" is a beta setting and is off by default. It can miss in noisy rooms. Use the shortcut or the microphone button.
- The first voice request after starting Talby can take up to a minute while the speech model loads.
- On-device AI answers short questions after a 2.5 GB download. Free cloud answers and cloud actions are optional and use your own free account.
- Calendar is read-only through a calendar link you paste; email needs an app password from your provider.
- Browser research (comparing pages, cited reports) is not available yet.
- Talby works on Windows only. It has been tested on one Windows 11 PC with an NVIDIA GPU.
- Supported systems: Windows 10 22H2 and Windows 11, 64-bit (x64). The full automated suite also runs in the cloud after every merge on Windows Server 2022 (the Windows 10 21H2 code base) and on the latest Windows Server. Windows on ARM and 32-bit Windows are not supported.
- Volume, brightness, battery and Wi-Fi/Bluetooth are checked live only on cloud machines without speakers, a battery or radios. There Talby correctly says the hardware is missing. These controls still need a check on a real laptop (owner test A-3). Wi-Fi, Bluetooth and Night light open the right Settings page; Talby does not flip those switches itself yet.
- The app is not code-signed yet, so Windows SmartScreen shows a warning.
- Automatic updates are built but stay off until the owner sets up signing and an update address (see the section below).
- Talby never sends email or messages for you; it prepares them for your approval.

## Release items added in 1.0.0-rc.47-dev.11
- The installer can't be fully built on Linux (electron-builder needs Windows or wine to make the uninstaller). It must be built and tested on the Windows PC. The portable build was built here through electron-builder itself, including the second-launch handoff.
- Automatic updates are built and tested against a fake update server only. They stay off until the owner creates the signing key and an https update address (A-7, B-6). The portable exe never updates itself.
- Until the installer is code-signed (B-4), Windows SmartScreen warns on first run. Talby's own update signature still protects updates.
- "Send feedback" can only copy or save until a feedback email or form is chosen (B-6).
- The first time voice is turned on, a build without the bundled speech model downloads about 486 MB. The offline build (`npm run dist:offline`) still has it inside.
- Privacy policy and terms are drafts (B-7). Nothing asks a user to accept them.

## Added in 1.0.0-rc.47-dev.15
- **Data folder:** the installed Talby uses `%APPDATA%\talby-desktop` unless the person picks another folder. Talby asks once, on its first start, if data already existed there or it finds another profile. It can't find a folder in a custom place (such as `D:\Talby-dev\current\profile`) by itself, so the person uses "Choose another folder…". Switching only works in the installed Talby, never in the portable exe. The test and installed copies can't both have the same data folder open at once: the second one hands off to the first.
- **First speech download:** it resumes after a dropped connection and retries twice by itself. It checks free space before downloading. Turning voice off stops it, and the part already downloaded is kept for next time.

## Added in 1.0.0-rc.47-dev.17
- **Uninstall:** your data is kept on purpose. After uninstalling, Talby says where it is so you can delete it yourself if you want.
- **Display scaling:** checked at 125%, 150% and 200% Windows scaling on small laptop screens. On short windows (under 620 pixels tall) the turtle companion is hidden so the conversation list stays readable. Scaling has only been checked in a simulated display, not yet on a real high-DPI laptop.

## Added in 1.0.0-rc.47-dev.18
- **Enhanced voice startup:** the second start skips re-checking unchanged model files, but the graphics-card runtime libraries are still checked every time for safety. How much faster this is hasn't been measured on a real PC yet.

## Added in 1.0.0-rc.47-dev.19
- **Open anything:** Talby opens any Start menu app, typed web address (https only) or standard folder. When several apps match equally well it asks which one. If a chat app isn't installed, it opens the official web version and says so.
- **Faster voice commands:** short complete commands end about 0.6 s after you stop talking. If a sentence sounds unfinished, Talby waits longer. Dictation pauses are unchanged. This hasn't been timed on a real PC yet.
- **New pill and app animation ("Tide"):** it is turned off when Windows or Talby asks for reduced motion, and toned down for high contrast. It hasn't been checked on a real graphics card yet.

## Added in 1.0.0-rc.47-dev.20
- **Shut down, restart and sleep:** Talby always asks first and never forces apps closed, so Windows still asks about unsaved work. They can't be part of a multi-step plan.
- **Dictation style:** Talby adjusts punctuation for chat apps and terminals only. Spoken email and web addresses ("anna at gmail dot com") work in English only.

## Added in 1.0.0-rc.47-dev.21
- **Alarms and reminders at a time:** "Wake me up at 7" and "Remind me tomorrow at 9 to call mom" work for today and tomorrow, and "Remind me on Friday at 10 to pay rent" works for any day in the coming week. A reminder with no time ("on Friday"), or further out ("in two weeks"), goes on the task list instead. They ring only while the PC is awake and Talby is running; one that came due while the PC was off rings when Talby next starts.

## Added in 1.0.0-rc.47-dev.22
- **Hourly reminders** ring only between 08:00 and 22:00. "Tomorrow morning" and "tonight" use a default time, and Talby says which time it picked.

## Added with the GitHub move (1 Dec, r7.3 source)
- **Cloud builds aren't signed.** The installer the cloud builds is the same kind as the PC build, but Windows SmartScreen warns about it until a code-signing certificate exists (B-4).
- **Voice runtime Python:** the bundled voice runtime uses CPython 3.12.10. That is the last 3.12 release with Windows installers, and newer 3.12 security fixes are source-only. Moving to 3.13 needs a review of the 3.12-specific WMI workaround in `audio/platform_support.py`.
- **What the cloud can't prove:** real microphones and voices, your own apps (Spotify, Discord, Steam), graphics-card animation, high-DPI hardware and the tray menu click itself. Those stay in owner guide A-3 and A-4.

## Metis (cloud actions)
- It can be wrong or give up: the latest benchmark, on practice screens, is shown in the project report. Real apps and real accounts are not proven yet.
- It asks before anything that buys, sends or deletes, and never types passwords or card details.
- It plays games against the computer only, and does not use password, sign-in, bank or health windows.
- Apps that do not name their buttons to Windows (many games) work only with the optional words or picture permissions.
