# Release and rollback runbook

## Environments
| Env | Desktop | Gateway | Website | Stripe |
|---|---|---|---|---|
| Development | `D:\Talby-dev\current`, isolated profile | local `node server/index.cjs` | `npm run preview` | sandbox |
| Preview / staging | signed RC installer to testers | staging host, test keys | Vercel Preview (protected) | sandbox |
| Production | public installer + updater | production host | Vercel Production | live (guardian approved) |

Never use production as a test bed. Live Stripe needs `NODE_ENV=production` and `TALBY_ENABLE_LIVE_PAYMENTS=I_HAVE_VERIFIED_TEST_MODE` (enforced in `server/stripe-config.cjs`).

## Release steps
1. Freeze: tag the commit; regenerate `SOURCE_MANIFEST.json`; record the build hash.
2. Gates: full suite on Windows; routing and action evaluation; UI 34/34 and UI states 3/3; Electron checks including `npm run check:electron-dpi` (125%, 150%, 200% scaling); native smoke; packaged voice protocols; npm audit.
3. Build installer; sign; verify with `signtool verify /pa`; write SHA-256 to `SHA256.txt`.
4. Clean-VM test: install, first run, sign in, one cloud answer, upgrade from previous, uninstall.
5. Gateway: back up the database (`server/backup.cjs`), run migrations (additive only), deploy to staging, smoke `/health`, then production.
6. Website: deploy Preview, review, promote to Production by hand.
7. Publish release notes with KNOWN_LIMITATIONS.

## Rollback
- **Desktop:** keep the previous signed installer and the previous install folder (already done for 0.2.11 → 0.2.12). Reinstall N-1; user data in AppData is forward-compatible because store migrations are additive. Rehearsed on every packaging change: `scripts/update-e2e-check.cjs` (installer.yml) updates an installed older build to the new one, writes a conversation in each version, runs the previous installer silently over the new one in the same folder, and checks that the older app starts and still has both conversations.
- **Gateway:** redeploy previous build; restore the pre-release backup only if a migration damaged data (migrations are additive and idempotent, tested across reopen). Restore with `node server/backup.cjs restore <backup.db> <live.db>` while the gateway is stopped. It checks the backup and a copy of it first, then renames the live database (and its -wal/-shm files) to `.before-restore-<time>` instead of deleting it, so a wrong restore can be undone. The drill is `tests/gateway-restore-drill.test.cjs`.
- **Website:** Vercel "Instant Rollback" to the previous production deployment.
- **Payments:** set `TALBY_PAYMENTS_MODE=test` to stop new checkouts; existing subscriptions continue in Stripe.

## Data safety rules
Never restore old profile snapshots over newer user data. Never delete user folders. Back up the profile before any activation step.

## Installer and signed updates (from 1.0.0-rc.47-dev.11)
Builds: `npm run dist` makes both `Talby-Setup-<version>.exe` (installer) and `Talby-<version>-Windows.exe` (portable). `npm run dist:installer` and `npm run dist:portable` make one each. `npm run dist:offline` makes a portable with the speech model inside.
Installer: per user, no admin, folder can be changed (on Mike's PC use `D:\Talby-dev\installed`; a silent test install is `Talby-Setup-<v>.exe /S /D=D:\Talby-dev\installed`). Start menu and desktop shortcuts. Uninstall keeps `%APPDATA%\talby-desktop`.
Publishing an update (owner only, after A-7 and B-6):
1. Build and test the installer on Windows. Sign it with the code-signing certificate once B-4 is done.
2. `npm run release:sign -- --key D:\Talby-keys\talby-update-private.pem --installer release\Talby-Setup-<v>.exe` writes `release\latest.json`.
3. Upload the installer, then `latest.json`, to the update address. Installed copies check a minute after start and every 6 hours, download in the background, verify the signature and SHA-512, and install when the person quits Talby (or presses Restart and update).
Proof on every packaging change (installer.yml): CI installs an older build made for a test update channel, serves the new installer and a `latest.json` signed with a throwaway key over local https, and the installed app refuses a tampered offer, then downloads, verifies, installs in place, restarts and keeps the person's tasks and conversations (`scripts/update-e2e-check.cjs`). The same run writes and verifies `SHA256SUMS.txt` (`scripts/release-checksums.cjs`); publish that file next to every download.
Updates go through Chromium's network stack, so they follow the Windows proxy and certificate settings on office and school networks.
Rollback: Talby never installs an older version automatically. To pull a bad release, put back the previous `latest.json` (installs stop at once), then publish a fixed, higher version.

Uninstall (from 1.0.0-rc.47-dev.17): after a normal uninstall Talby shows one note saying conversations, memory and settings were kept, and where. The note never shows during an automatic update or a silent (`/S`) uninstall, and the uninstaller never deletes the data folder.
