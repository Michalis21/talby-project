import React, { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'

export function useHeroEntrance(ref) {
  useLayoutEffect(() => {
    const heading = ref.current
    if (!heading) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const expired = heading.hasAttribute('data-motion-start') &&
      !heading.getAnimations().some(animation => animation.animationName === 'hero-wait')
    heading.removeAttribute('data-motion-start')
    if (expired || reduce.matches || window.scrollY > 0) return

    const intro = gsap.fromTo(heading, { y: 16, opacity: 0.65 }, {
      lazy: false, paused: true, immediateRender: true, y: 0, opacity: 1,
      duration: 0.85, ease: 'power3.out',
    })
    function start() {
      gsap.ticker.remove(start)
      intro.play()
    }
    function cleanup() {
      gsap.ticker.remove(start)
      intro.revert()
      reduce.removeEventListener('change', cleanup)
    }
    intro.eventCallback('onComplete', cleanup)
    gsap.ticker.add(start)
    reduce.addEventListener('change', cleanup)
    return cleanup
  }, [ref])
}

export function HeroHeading({ children, ...props }) {
  const ref = useRef(null)
  useHeroEntrance(ref)
  return <h1 ref={ref} {...props}>{children}</h1>
}
