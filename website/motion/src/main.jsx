import React, { StrictMode, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { gsap } from 'gsap'
import { SmoothScroll } from './components/SmoothScroll'
import { HeroHeading, useHeroEntrance } from './components/HeroHeading'

// This preview owns the ticker. Configure it once, outside reusable components.
gsap.ticker.lagSmoothing(0)

function ExistingPage() {
  const heading = useRef(document.getElementById('hero-h'))
  useHeroEntrance(heading)
  return null
}

function Example() {
  return (
    <main>
      <HeroHeading>Your PC, at the sound of <em>your voice.</em></HeroHeading>
      <a href="#next">See how it works</a>
      <section id="next"><h2>One request. One result.</h2><a href="#top">Back to top</a></section>
    </main>
  )
}

const mount = document.getElementById('motion-root')
createRoot(mount).render(
  <StrictMode>
    <SmoothScroll>{mount.hasAttribute('data-example') ? <Example /> : <ExistingPage />}</SmoothScroll>
  </StrictMode>
)
