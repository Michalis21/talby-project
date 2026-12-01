# Talby website: owner guide

Everything below is what is left for people, not code. Steps marked **Guardian** need the responsible adult who owns the accounts, because they involve money, legal terms, a domain or DNS. Nothing here has been done on your behalf.

## Status today

| Item | State |
| --- | --- |
| Website | Built, tested, deployed to a free `workers.dev` preview (see FINAL_REPORT.md for the link) |
| Search engines | Blocked on purpose (`noindex`, robots.txt `Disallow`) until the real domain is live |
| Download | Honest "not available yet" card. No button points at a file, because no tested installer exists yet |
| Cost | €0. One assets-only Worker; no Worker code runs, so requests are free and unlimited |

## Next step: the first public download

A tested installer now exists: `Talby-Setup-1.0.0-rc.47-dev.14.exe` (about 217 MB, unsigned), from r6.4, which passed 728 of 729 tests on Mike's PC. It is **not** published. Publishing waits for Mike's go, because it's an unsigned development build. It can't sit inside the website, because Cloudflare's limit is 25 MiB per file. So first choose a host in step 2: GitHub Releases needs no payment step; R2 needs the guardian. Then fill in `release/manifest.available.draft.json` (only the URL, exact byte count and SHA-256) and follow step 3. If r6.5 passes first, publish that one instead and change the version.

## 1. Mike: build and test the installer (done for r6.4; repeat for each new version)

1. On the PC, in `D:\Talby-dev`: `npm run build:desktop-host`, `npm run build:system-host`, `npm test`, then `npm run dist`.
2. Install `release\Talby-Setup-<version>.exe` on a **fresh Windows user account** and try the first-run flow, voice and a few commands.
3. If it passes, note the file's size and checksum in PowerShell:
   ```powershell
   (Get-Item .\release\Talby-Setup-*.exe).Length
   Get-FileHash .\release\Talby-Setup-*.exe -Algorithm SHA256
   ```

## 2. Guardian: choose where the installer is hosted

The installer is far larger than Cloudflare's 25 MiB per-file limit for website files, so it can't live inside the website itself. Two options, both free for Talby's size:

**A. GitHub Releases on a public "talby-releases" repository (recommended to start).** Free, no payment method, files up to 2 GiB, reliable downloads. The app's source can stay private; only the installer is public. Steps: create a public repo `talby-releases` → Releases → Draft a new release → tag `v<version>` → attach the `.exe` → Publish. The download link looks like `https://github.com/<user>/talby-releases/releases/download/v<version>/Talby-Setup-<version>.exe` (versioned, as the site requires).

**B. Cloudflare R2.** 10 GB storage, 1 million writes and 10 million reads per month free, and no charge for downloads (egress). But R2 must be switched on in the Cloudflare dashboard, which goes through a checkout that asks for a payment method, and usage above the free allowance is billed. Only do this if the guardian agrees, and then: create a bucket `talby-downloads`, upload to `windows/<version>/Talby-Setup-<version>.exe`, and connect a custom domain such as `downloads.<your-domain>` (the free `r2.dev` address is rate-limited and not meant for public downloads). Set a billing notification in the dashboard.

## 3. Mike: publish the release on the site

1. In `talby-website/release/manifest.json` set `"status": "available"` and fill `release`:
   ```json
   "release": {
     "version": "1.0.0-rc.47",
     "date": "2026-12-01",
     "signed": false,
     "artifacts": [{ "kind": "installer", "arch": "x64", "file": "Talby-Setup-1.0.0-rc.47.exe",
       "url": "https://…/v1.0.0-rc.47/Talby-Setup-1.0.0-rc.47.exe", "bytes": 187654321, "sha256": "…64 lowercase hex…" }]
   }
   ```
   Also update `notes` with what changed. Keep `"signed": false` until the file is really signed.
2. `npm test` then `npm run deploy` (with the same `SITE_URL` as before).
3. Download it from the live site, run `Get-FileHash`, and check the checksum matches the page.

## 4. Guardian: the domain (only when you're ready)

Nothing about any domain has been bought, moved or changed. When a domain is chosen:

1. **Before changing anything**, write down every existing DNS record at the current provider, especially MX, SPF (`TXT v=spf1`), DKIM and DMARC (`_dmarc`) if the domain sends or receives email. Screenshot them. This is the recovery plan: if anything breaks, put these records back.
2. Add the domain to Cloudflare (Free plan) and check that Cloudflare imported every record from step 1. Fix any that are missing **before** switching nameservers.
3. Switch the nameservers at the registrar to the two Cloudflare gives you. Email keeps working only if the MX/SPF/DKIM/DMARC records were copied.
4. In Cloudflare → Workers & Pages → `talby-site` → Settings → Domains & Routes → Add → Custom domain → `talby.<tld>` (and `www` if wanted).
5. Redeploy for search engines: `SITE_URL=https://<domain> INDEXABLE=1 npm run deploy` (PowerShell: `$env:SITE_URL="https://<domain>"; $env:INDEXABLE="1"; npm run deploy`).
6. Optional, free: add the site to Google Search Console and submit `https://<domain>/sitemap.xml`.

## 5. Mike: put the website in Git (A-1)

1. Create a **private** GitHub repository (or a folder in the Talby repo when it exists) and push `talby-website`.
2. Optional: Cloudflare → `talby-site` → Settings → Build → Connect repository. Production branch `main`, build command `npm run build`, deploy command `npx wrangler deploy`, non-production branch command `npx wrangler versions upload` (gives each branch a preview URL without touching the live site). Check the Workers Builds free allowance in the dashboard before turning it on.

## 6. Guardian: legal pages (B-7)

The Privacy and Terms pages describe how the website and app really work and say clearly that they are preview texts. Before the public launch, a guardian and ideally a lawyer should review `talby-release/PRIVACY_POLICY_DRAFT.md` and `TERMS_OF_USE_DRAFT.md`, name the legal person responsible, and decide the minimum age. Then the site pages get replaced with the approved text.

## 7. Later: code signing (B-4)

Until the installer is signed, SmartScreen warns every new user, and the site says so. Signing needs a paid certificate or signing service and identity checks, so it's a guardian decision. When it's done, set `"signed": true` and `"publisher": "<name Windows shows>"` in the manifest.

## Free plan limits used (checked 29 Nov 2026 against developers.cloudflare.com)

| Limit | Free allowance | Talby website use |
| --- | --- | --- |
| Worker requests | 100,000/day | 0 (assets-only: no Worker code runs) |
| Static asset requests | Free, unlimited | All site traffic |
| Files per Worker version | 20,000 | 26 |
| Max file size | 25 MiB | Largest file 158 KB (og.png) |
| R2 storage / reads / writes | 10 GB-month / 10 M / 1 M per month | Not used |
