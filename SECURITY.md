# Security

Talby runs on your own PC and keeps your files, clipboard and conversations there. If you find a way to break that promise, please tell us privately first.

## Reporting a vulnerability

- Email **librys2026@gmail.com** with the subject "Talby security", or use GitHub's **Report a vulnerability** button under this repository's **Security** tab.
- Include the Talby version (Settings → About), what you did, and what happened. A short screen recording helps.
- Please don't open a public issue for a security problem, and don't test against other people's computers or accounts.

We aim to reply within 7 days and to fix confirmed problems in the next release, crediting you if you'd like.

## Supported versions

Only the latest release gets security fixes. Talby updates itself when updates are turned on.

## What is in scope

- The Talby desktop app and its Windows helpers (`desktop/native-host`)
- The Talby browser extension and its native host (`browser/`)
- The update check and installer

Out of scope: third-party services Talby can connect to (OpenRouter, Spotify, Open-Meteo and others); report those to their owners.
