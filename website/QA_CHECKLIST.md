# Talby website: 120-point review with evidence

Legend: **Pass** = checked and met. **Owner** = needs an owner or guardian action (see OWNER_GUIDE.md). **N/A** = doesn't apply, with the reason given. Evidence names the file, test or measurement. "Local" means `wrangler dev` (the real Cloudflare asset router) plus headless Chrome; "Live" means the deployed workers.dev preview.

**Automated proof (2 Dec 2026):** `.github/workflows/website.yml` re-checks the accessibility, layout, links, headers, page weight, SEO and Lighthouse items below on every website change and weekly (`npm test` and `npm run check` locally). Each example phrase on the home page is also run through the real Talby router (`tests/claims.test.mjs`).

## A. Brand and visual identity
| # | Item | Status | Evidence |
|---|---|---|---|
| 1 | Organic Intelligence art direction | Pass | Talby Shore tokens (sand #F5F2EC, shell ink #13201B, lagoon #0B7D6E) taken from the approved app `shore.css`; `src/assets/site.css` :root |
| 2 | Distinctive logo | Pass | Turtle inside a dark capsule, the same shape as the in-app pill, plus a tight 720-weight wordmark (`.brand-mark`) |
| 3 | Mascot placement | Pass | Turtle appears only in the logo, the pill and the closing band, like in the app; never as decoration |
| 4 | Consistent colours | Pass | One accent (lagoon); coral reserved for "Not yet" caution badges |
| 5 | Editorial typography | Pass | Inter Tight variable (bundled with the app), display tracking −0.045em, balanced wrapping |
| 6 | Controlled weights | Pass | 420 body, 520–640 UI, 680–720 display only |
| 7 | Spacing system | Pass | 4 px scale `--s1`…`--s10`, section rhythm with `clamp()` |
| 8 | Whitespace | Pass | Screenshot review at 5 sizes |
| 9 | Borders and shadows | Pass | Three shadow levels, no hard borders on cards |
| 10 | No generic AI patterns | Pass | No purple gradients, glassy blobs, stock 3D, fake logos or testimonials; real app screenshots and a recreation of the real pill |

## B. Hero and first impression
| 11 | Memorable headline | Pass | "Your PC, at the sound of your voice." |
| 12 | Clear explanation | Pass | Lede names what it is, where it sits and five real actions |
| 13 | Supporting copy | Pass | Four fact tiles under the stage (free, on-PC, asks first, says where it answered) |
| 14 | Original composition | Pass | Desktop "desk" with the real app window and the live pill at the top, like on Windows |
| 15 | Genuine product preview | Pass | Real Talby Shore screenshots (`talby-redesign/screenshots/after`), only a "Browser preview" label painted out |
| 16 | Quality assets | Pass | WebP at 960/1600 px from 2560 px originals |
| 17 | Primary CTA | Pass | "Get Talby for Windows" (becomes "Download" automatically when a release is published) |
| 18 | Secondary CTA | Pass | "See how it works" |
| 19 | Desktop proportions | Pass | Pill and top of the app visible at 1440×900 |
| 20 | Mobile first viewport | Pass | Headline, lede, both CTAs and the pill visible at 390×844 |

## C. Navigation and information architecture
| 21 | Navigation bar | Pass | Sticky, transparent over the hero, frosted once scrolled |
| 22 | Logo position | Pass | Same component in header and footer |
| 23 | Page hierarchy | Pass | Home, Download, Support, Privacy, Terms, 404 |
| 24 | Product navigation | Pass | Features, How it works, Privacy, FAQ, Support |
| 25 | Accessible mobile menu | Pass | Real `<button aria-expanded aria-controls>`, Escape closes and returns focus, closes on link tap and on resize |
| 26 | Smooth interactions | Pass | Smooth scroll only without reduced motion; scroll padding clears the sticky header |
| 27 | Active states | Pass | `aria-current="page"` styled on Support/Download |
| 28 | Footer navigation | Pass | Product, Help, Trust columns |
| 29 | No dead links | Pass | Build fails on any missing internal page, asset or `#anchor` (`build.mjs` self-check); live route sweep all 200/301/302/404 as designed |
| 30 | No unnecessary items | Pass | Old "Plans/Premium" removed: Talby is free |

## D. Product storytelling
| 31 | Voice-first | Pass | "Press, speak, done." 3 steps |
| 32 | Floating pill | Pass | Animated recreation of real pill states (idle, listening with live words, working, answer) |
| 33 | Real capabilities | Pass | Every capability checked against r6.4 source (`intent.cjs`, `dictation.cjs`, `write-mode.cjs`, `hold-to-talk`) |
| 34 | Example workflows | Pass | "Say …" examples on every card |
| 35 | Model selection | Pass | "AI and models": actions, on-device AI, free cloud AI; Automatic vs Local only |
| 36 | Honest providers | Pass | Only OpenRouter (own account, free non-training models) and Ollama, as in r6.0/r6.4 |
| 37 | Agentic assistance | Pass | Read and use a connected window, with approval |
| 38 | Privacy and permissions | Pass | Stays / asks first / can leave / no tracking |
| 39 | Realistic screenshots | Pass | Two real screenshots, captioned as real |
| 40 | Consistent narrative | Pass | Hero → how → what → modes → AI → app → privacy → status → FAQ → CTA |

## E. Download experience
| 41 | Prominent CTA | Pass | Header, hero, closing band, /download/ |
| 42 | Windows compatibility | Pass | Windows 11 x64 tested; Windows 10 and Arm stated as untested/unsupported |
| 43 | Correct version | Pass | From `release/manifest.json`: next 1.0.0-rc.47, latest build 1.0.0-rc.47-dev.14 |
| 44 | Real artifact | Owner | No tested installer exists yet, so no button links a file. Build refuses placeholder or unversioned URLs (10/10 tests) |
| 45 | Architecture | Pass | x64 only; build refuses other architectures until the page supports them |
| 46 | Accurate file size | Owner | Rendered from the real byte count once published |
| 47 | Install instructions | Pass | /download/#install, 5 steps incl. SmartScreen |
| 48 | Release notes | Pass | /download/#notes from the manifest |
| 49 | Checksum | Pass (mechanism) / Owner (value) | SHA-256 with copy button + PowerShell guide /download/#verify |
| 50 | Signing status | Pass | "Not signed yet. SmartScreen will warn" stated everywhere; `signed` must be explicit |

## F. Conversion and onboarding
| 51 | CTAs throughout | Pass | 4 placements |
| 52 | Consistent CTA style | Pass | One `.btn` system (dark, ghost, light) |
| 53 | No misleading claims | Pass | "Preview", "coming soon", status section with Not yet/Beta badges |
| 54 | Simple flow | Pass | One page, one button when available; `/download/windows` stable link |
| 55 | First-use instructions | Pass | Install step 4–5, How it works |
| 56 | Sign-in entry point | N/A | No website account exists; optional OpenRouter sign-in happens in the app, explained in FAQ |
| 57 | No registration barrier | Pass | No form, no email gate; "Email me when it's ready" opens the visitor's own mail app |
| 58 | Honest availability | Pass | Status section and limitations list |
| 59 | FAQ | Pass | 9 questions from real support topics |
| 60 | Support contact | Pass | librys2026@gmail.com on Support, footer, FAQ, 404 |

## G. Responsive
| 61–65 | 1920, 1440, 1280, 820, 390 px | Pass | Local Playwright run on all 6 pages × 5 sizes; live screenshots on the PC |
| 66 | Navigation behaviour | Pass | Desktop nav ≥ 921 px, menu button below |
| 67 | No horizontal overflow | Pass | `scrollWidth − innerWidth = 0` on every page/size (two overflows found and fixed: hero glow, long PowerShell command) |
| 68 | Image cropping | Pass | Fixed 16:10 ratio, `object-position: top` |
| 69 | Mobile type | Pass | 16 px body, display clamps to 40 px |
| 70 | Touch targets | Pass | Buttons ≥ 44 px, menu 48 px; automated check flagged none outside text links |

## H. Accessibility
| 71 | Semantic HTML | Pass | header/nav/main/section/footer, lists, dl, figure |
| 72 | Heading hierarchy | Pass | Exactly one h1 per page (build-enforced); h2 per section |
| 73 | Keyboard navigation | Pass | Skip link, native controls, details/summary |
| 74 | Focus indicators | Pass | 3 px lagoon outline, glow variant on dark |
| 75 | Contrast | Pass | Lighthouse a11y 100; muted text darkened to 5.3:1; dark-band button contrast bug found and fixed |
| 76 | Alt text | Pass | Descriptive alt on screenshots; decorative turtles `alt=""`; build fails on missing alt |
| 77 | Form labels | N/A | No forms |
| 78 | Screen-reader controls | Pass | Animated pill is `aria-hidden`, described in text; Pause/Next buttons labelled, `aria-pressed` |
| 79 | Reduced motion | Pass | No autoplay, no reveal, no smooth scroll under `prefers-reduced-motion` |
| 80 | Accessible errors | Pass | 404 explains and offers two routes; copy buttons announce "Copied" |

## I. Performance
| 81 | Image formats | Pass | WebP; PNG only for OG/icons |
| 82 | Responsive images | Pass | `srcset` 960/1600 + `sizes` |
| 83 | Lazy loading | Pass | Below-the-fold screenshot `loading="lazy"`; hero image `fetchpriority="high"` |
| 84 | Font loading | Pass | One 44 KB variable woff2, preloaded, `font-display: swap` |
| 85 | Minimal JS | Pass | One small script (2 KB compressed), deferred; site fully works without it |
| 86 | No unused dependencies | Pass | Zero runtime dependencies; Wrangler is dev-only |
| 87 | Layout shift | Pass | CLS 0.015 home, 0 download (local Lighthouse mobile) |
| 88 | Fast first render | Pass | LCP 1.5 s home / 1.4 s download on Lighthouse's throttled mobile profile |
| 89 | Mobile loading | Pass | Whole site 450 KB; the home page first screen is about 82 KB compressed on mobile (HTML, CSS, JS, font, hero image) |
| 90 | Measured Web Vitals | Pass | Lighthouse local and live (FINAL_REPORT.md) |

## J. SEO
| 91 | Unique titles | Pass | 6 distinct titles |
| 92 | Meta descriptions | Pass | Per page |
| 93 | Canonical | Pass | Absolute, from `SITE_URL`; verified live |
| 94 | Open Graph | Pass | Title, description, URL, image, alt, locale |
| 95 | Social image | Pass | `og.png` 1200×630 |
| 96 | Sitemap | Pass | `/sitemap.xml` (404 excluded) |
| 97 | robots.txt | Pass | Preview: `Disallow: /`; production: allow + sitemap |
| 98 | Structured data | Pass | `SoftwareApplication` JSON-LD, price 0, version when released |
| 99 | Search-friendly structure | Pass | Lighthouse SEO audits pass except crawlability (intentional) |
| 100 | Indexing configuration | Pass | `noindex` meta + `X-Robots-Tag` on the preview; flips with `INDEXABLE=1` on the real domain |

## K. Trust and reliability
| 101 | Privacy information | Pass (preview) / Owner | Accurate website + app privacy page; formal policy needs guardian and lawyer review (B-7) |
| 102 | Terms | Pass (preview) / Owner | Plain preview terms labelled as such; full terms B-7 |
| 103 | Cookies and consent | Pass | No cookies, no third-party requests, so no banner needed |
| 104 | Secure external links | Pass | One external link, `rel="noopener noreferrer"`; HSTS; CSP with no third-party origins |
| 105 | No exposed credentials | Pass | No keys in the site; Wrangler token stays on the PC |
| 106 | No debug info | Pass | No source maps, comments or console output |
| 107 | No broken routes | Pass | Live sweep of 14 URLs |
| 108 | No failing forms | N/A | No forms; email links only |
| 109 | Useful 404 | Pass | Real 404 status, pill-styled message, two routes, support link |
| 110 | Error handling | Pass | Clipboard failure falls back to "Select and copy"; JS-free fallback for every feature |

## L. Final refinement
| 111 | Transitions | Pass | Two curves (spring for touch, glide for arrival) as in the app |
| 112 | Hover states | Pass | Lift + shadow on buttons and cards |
| 113 | Button press | Pass | 0.97 press scale |
| 114 | Purposeful motion | Pass | Only the pill demo and a one-time reveal below the fold |
| 115 | Iconography | Pass | One 24 px stroke icon set, 1.8 px stroke |
| 116 | Radii | Pass | 10/14/22/28 px + capsules |
| 117 | Loading states | N/A | Static pages; nothing loads asynchronously |
| 118 | No placeholder content | Pass | Build fails on "lorem", "TODO", "[[", "placeholder" |
| 119 | Cross-browser | Partial | Chrome (Linux) and the PC's Chrome/Edge; Firefox and Safari not tested here |
| 120 | Screenshot review | Pass | 60 local screenshots reviewed; live screenshots on the PC |
