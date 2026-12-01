# Integration access matrix

| Integration | Role in Talby | Product state | Access in this session (28 Nov) | Needed to finish |
|---|---|---|---|---|
| Windows desktop helper (C#) | Windows, apps, focus, split | Verified on PC | – | Signing |
| Chrome extension + native host | Shared tabs, page actions | Implemented; tabs sharing verified earlier | – | Chrome Web Store listing (owner) |
| Spotify (media session, URI) | Music | Implemented; Windows-only tests | – | Live retest |
| Firebase Auth (Google) | Sign-in | Implemented | Config in source | Owner: key restrictions, OAuth consent screen |
| Hosted gateway | Cloud AI, plans | Implemented, not deployed | – | Host + keys |
| Anthropic / OpenAI / Gemini APIs | Cloud answers | Implemented, mocked | No keys | Owner/guardian API accounts |
| Stripe | Premium | Test mode | Sandbox readable | Webhook endpoint after hosting; live needs guardian |
| Google Calendar / Gmail | Calendar, email actions | Blocked | – | OAuth verification (Gmail restricted scopes need a security assessment) |
| Microsoft Graph (Outlook, calendar) | Calendar, email | Blocked | – | Entra app registration, publisher verification |
| GitHub | Source control, CI | Not used yet | No repo attached | Owner creates/attaches repo |
| Vercel | Website preview/production | Not deployed | Signed in, team scope not authorised | Owner approves team access |
| Figma | Design handoff | Not used | View seat only | Edit seat (paid) or skip |
| Supabase | – | Not used by Talby | No projects | None: keep Firebase + SQLite |
| Linear, Notion | Planning | – | Not available here | Optional |
