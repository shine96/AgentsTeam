import { useEffect, useRef, type ReactNode } from 'react'

/** Light snowfall over the window (theme effect). Ignores the mouse. */
export function Snow(): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')!
    let w = 0
    let h = 0
    const dpr = window.devicePixelRatio || 1
    const resize = (): void => {
      w = canvas.width = innerWidth * dpr
      h = canvas.height = innerHeight * dpr
    }
    resize()
    addEventListener('resize', resize)

    const flakes = Array.from({ length: 70 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: (Math.random() * 1.8 + 0.6) * dpr,
      v: (Math.random() * 0.5 + 0.25) * dpr,
      drift: Math.random() * Math.PI * 2,
      a: Math.random() * 0.5 + 0.35
    }))

    let raf = 0
    const tick = (): void => {
      ctx.clearRect(0, 0, w, h)
      for (const f of flakes) {
        f.y += f.v
        f.drift += 0.01
        f.x += Math.sin(f.drift) * 0.35 * dpr
        if (f.y > h + 5) {
          f.y = -5
          f.x = Math.random() * w
        }
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${f.a})`
        ctx.fill()
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
    }
  }, [])

  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-40 size-full" aria-hidden />
}
