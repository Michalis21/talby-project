# Talby motion preview

This folder is an independent Vite + React project using JavaScript and plain CSS. Run it from the repository root with Node 24 and npm.

```sh
cd website/motion
npm ci
npm run dev
```

Open the Local URL for the standalone example. Stop with Ctrl+C, then run `npm run site` for the six-page Talby preview. Rebuild that preview after edits. The preview uses its own dist directory. The regular Cloudflare build does not ship these assets.

To reproduce the dependencies in a fresh Vite React project, use these commands.

```sh
npm install --save-exact gsap@3.15.1 lenis@1.3.32 react@19.3.1 react-dom@19.3.1
npm install --save-dev --save-exact vite@8.4.4
```

## Component setup

See src/main.jsx for the working entry. Register ScrollTrigger once. The entry sets GSAP lag smoothing globally because this preview owns the clock. The SmoothScroll component supplies seconds converted to milliseconds on GSAP's ticker, updates ScrollTrigger, and removes its listeners on unmount or a preference change. Keep one instance above routes. There is no transformed scroll container. Hash links, focus and browser history remain native. Apply data-lenis-prevent to independently scrolling panels. Refresh ScrollTrigger after late layout changes when adding pinned sections.

```jsx
import React from 'react'
import { SmoothScroll } from './components/SmoothScroll'
import { HeroHeading } from './components/HeroHeading'

export function App() {
  return (
    <SmoothScroll>
      <HeroHeading>Your PC, at the sound of <em>your voice.</em></HeroHeading>
    </SmoothScroll>
  )
}
```

## Adding community components

From website/motion, create folders with the following PowerShell command.

```powershell
New-Item -ItemType Directory -Force src/components/react-bits, src/components/community
```

1. On [React Bits](https://reactbits.dev/), select JavaScript and CSS on the component's Code tab. Copy its JSX and CSS together into src/components/react-bits. For GradientText use GradientText.jsx and GradientText.css, keeping the relative CSS import. Install only the dependencies shown for the selected version.
2. On [21st.dev](https://21st.dev/community/components), select a component and review its source, license and dependencies. Prefer a plain CSS version. Copy the component and its local imports into src/components/community. Replace project-specific @/ imports with relative paths. For TSX, keep the .tsx extension and use valid JS imports from the entry. Vite transpiles TSX without type checking. Tailwind utility classes need a Tailwind setup or equivalent CSS. Do not paste a registry command that assumes shadcn aliases into this plain CSS project.
3. For example, if the copied component imports motion/react, run `npm install motion`. For lucide-react icons, run `npm install lucide-react`. Use the source's actual export name. A default export saved as CommunityButton.jsx can be imported in src/main.jsx as follows.

```jsx
import CommunityButton from './components/community/CommunityButton'
```

Render it in Example, test keyboard focus and reduced motion, then build. For looping effects use a static fallback when reduced motion is enabled. Keep animation ownership on separate elements so two libraries never write the same transform. Review untrusted source before running it.

## Verification

Reload the example and watch the heading settle. Tab to the link and press Enter. Test the wheel, then enable reduced motion. The html element should lose the lenis class and the heading should remain visible. Touch scrolling stays native. Test the full preview with `npm run site` and check /#how and /download/. No additional community components are bundled by default.

[Lenis integration](https://github.com/darkroomengineering/lenis#gsap-scrolltrigger) · [GSAP matchMedia](https://gsap.com/docs/v3/GSAP/gsap.matchMedia()/) · [Vite manifest](https://vite.dev/guide/backend-integration.html)
