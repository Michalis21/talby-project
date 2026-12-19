import { useEffect } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import './scroll.css'

gsap.registerPlugin(ScrollTrigger)

// One instance at the application root. Leave touch and navigation native.
export function SmoothScroll({ children }) {
  useEffect(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference) and (any-pointer: fine)', () => {
      const lenis = new Lenis({
        autoRaf: false,
        smoothWheel: true,
        syncTouch: false,
        anchors: false,
        lerp: 0.1,
        prevent: el => el.matches('dialog, textarea, [data-lenis-prevent]'),
      })
      const tick = seconds => lenis.raf(seconds * 1000)
      const off = lenis.on('scroll', ScrollTrigger.update)
      gsap.ticker.add(tick)
      ScrollTrigger.refresh()
      return () => {
        gsap.ticker.remove(tick)
        off()
        lenis.destroy()
      }
    })
    return () => media.revert()
  }, [])
  return children
}
