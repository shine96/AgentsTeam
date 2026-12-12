import { useEffect, useRef, type ReactNode } from 'react'
import type { AgentView } from '@shared/types'
import { colorOf } from '../ui'

/*
 * Theme effects "snow" and "snowdrift", drawn on one full-window canvas.
 *
 * The approach follows SnowTale (https://github.com/zeyu-snowtale/SnowTale,
 * MIT): flakes fall in three depth layers with gusty wind; snow that lands on
 * a surface (any element with `data-snow-surface`) builds a heightmap that
 * spreads and slumps into rounded mounds; when a pile is full, a snowplow
 * driven by one of the team's agents clears it, pushing a wave of snow and
 * throwing clumps. Decorative only: ignores the mouse, off with reduced motion.
 */

const COL_W = 3
const MAX_H = 11
const GRAVITY = 620
/** Sweep when a pile is this full, or this long after the last sweep. */
const SWEEP_FILL = 0.82
const SWEEP_EVERY_S = 100
const PLOW_SCALE = 0.8
const SWEEP_S = 6.5

interface Layer {
  r: [number, number]
  v: [number, number]
  a: [number, number]
  sway: [number, number]
  wind: number
  share: number
  lands: boolean
}
const LAYERS: Layer[] = [
  { r: [0.7, 1.1], v: [24, 40], a: [0.36, 0.56], sway: [5, 10], wind: 0.5, share: 0.28, lands: false },
  { r: [1.1, 1.7], v: [44, 70], a: [0.65, 0.85], sway: [9, 16], wind: 0.85, share: 0.34, lands: true },
  { r: [1.7, 2.7], v: [75, 115], a: [0.88, 1], sway: [14, 24], wind: 1.15, share: 0.38, lands: true }
]

interface Flake {
  x: number
  y: number
  r: number
  v: number
  a: number
  sway: number
  swayF: number
  phase: number
  layer: Layer
  sparkle: boolean
}
interface Clump {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
}
interface Pile {
  el: Element
  x: number
  y: number
  w: number
  h: Float32Array
  caps: Float32Array
}
interface Plow {
  pile: Pile
  x: number
  endX: number
  speed: number
  prevFront: number
  wave: number
  driver: AgentView | null
  t: number
  /** Set once it reaches the end and tumbles off. */
  fall?: { t: number; y: number; vy: number; rot: number }
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a)

export function Snow({ drift = false, agents = [] }: { drift?: boolean; agents?: AgentView[] }): ReactNode {
  const ref = useRef<HTMLCanvasElement>(null)
  const agentsRef = useRef(agents)
  agentsRef.current = agents

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    let W = 0
    let H = 0
    const resize = (): void => {
      W = innerWidth
      H = innerHeight
      canvas.width = W * dpr
      canvas.height = H * dpr
    }
    resize()
    addEventListener('resize', resize)

    const target = Math.round(Math.min(110, (innerWidth * innerHeight) / 11000))
    const flakes: Flake[] = []
    const clumps: Clump[] = []
    const piles = new Map<Element, Pile>()
    let plow: Plow | null = null
    let lastSweep = performance.now() / 1000
    let turn = 0
    let lastScan = 0
    let lastCheck = 0

    const spawn = (y?: number): Flake => {
      const p = Math.random()
      const layer = p < LAYERS[0].share ? LAYERS[0] : p < LAYERS[0].share + LAYERS[1].share ? LAYERS[1] : LAYERS[2]
      return {
        x: rand(-20, W + 20),
        y: y ?? rand(-30, -5),
        r: rand(...layer.r),
        v: rand(...layer.v),
        a: rand(...layer.a),
        sway: rand(...layer.sway),
        swayF: rand(0.6, 1.4),
        phase: rand(0, Math.PI * 2),
        layer,
        sparkle: layer === LAYERS[2] ? Math.random() < 0.6 : layer === LAYERS[1] && Math.random() < 0.3
      }
    }
    for (let i = 0; i < target; i++) flakes.push(spawn(rand(0, H)))

    // ------------------------------------------------------------ piles
    const capsFor = (n: number): Float32Array => {
      const caps = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const edge = Math.min(i + 0.5, n - i - 0.5) * COL_W
        const wave = 0.86 + 0.14 * Math.sin(i * 0.09)
        caps[i] = MAX_H * wave * Math.sqrt(Math.min(1, edge / (MAX_H * 2.2)))
      }
      return caps
    }
    /** Find surfaces and keep their piles in step with their size. */
    const scan = (): void => {
      if (!drift) return
      const seen = new Set<Element>()
      for (const el of document.querySelectorAll('[data-snow-surface]')) {
        const r = el.getBoundingClientRect()
        if (r.width < 40) continue
        seen.add(el)
        const inset = 8
        const x = r.left + inset
        const w = r.width - inset * 2
        const n = Math.max(4, Math.floor(w / COL_W))
        let p = piles.get(el)
        if (!p || p.h.length !== n) {
          const h = new Float32Array(n)
          const caps = capsFor(n)
          // Keep the snow when the box is resized; start new boxes half full.
          for (let i = 0; i < n; i++) {
            h[i] = p ? p.h[Math.floor((i / n) * p.h.length)] : caps[i] * rand(0.35, 0.55)
            h[i] = Math.min(h[i], caps[i])
          }
          p = { el, x, y: r.top + 1, w, h, caps }
          piles.set(el, p)
        }
        p.x = x
        p.y = r.top + 1
        p.w = w
      }
      for (const el of [...piles.keys()]) if (!seen.has(el)) piles.delete(el)
    }

    const add = (p: Pile, c: number, amount: number): void => {
      // A soft, wide kernel so single flakes do not leave spikes.
      const weights = [1, 0.85, 0.65, 0.45, 0.28, 0.14]
      for (let d = -5; d <= 5; d++) {
        const i = c + d
        if (i < 0 || i >= p.h.length) continue
        p.h[i] = Math.min(p.caps[i], p.h[i] + amount * weights[Math.abs(d)])
      }
    }
    /** Snow slumps: steep steps between neighbours even out. */
    const relax = (p: Pile): void => {
      for (let k = 0; k < 2; k++) {
        for (let i = 0; i < p.h.length - 1; i++) {
          const d = p.h[i] - p.h[i + 1]
          if (Math.abs(d) <= 0.45) continue
          const m = (Math.abs(d) - 0.45) * 0.3
          const [hi, lo] = d > 0 ? [i, i + 1] : [i + 1, i]
          const room = p.caps[lo] - p.h[lo]
          const mv = Math.min(m, room)
          p.h[hi] -= mv
          p.h[lo] += mv
        }
      }
    }
    const fill = (p: Pile): number => {
      let s = 0
      let c = 0
      for (let i = 0; i < p.h.length; i++) {
        s += p.h[i]
        c += p.caps[i]
      }
      return c ? s / c : 0
    }

    const pilePath = (p: Pile, dy = 0): Path2D => {
      const path = new Path2D()
      const top = (i: number): number => p.y - p.h[i] + dy
      path.moveTo(p.x, p.y + dy)
      path.lineTo(p.x, top(0))
      for (let i = 0; i < p.h.length - 1; i++) {
        const x = p.x + (i + 0.5) * COL_W
        const mx = x + COL_W / 2
        path.quadraticCurveTo(x, top(i), mx, (top(i) + top(i + 1)) / 2)
      }
      path.lineTo(p.x + p.h.length * COL_W, top(p.h.length - 1))
      path.lineTo(p.x + p.h.length * COL_W, p.y + dy)
      path.closePath()
      return path
    }
    const drawPile = (p: Pile): void => {
      let total = 0
      for (const v of p.h) total += v
      if (total < 0.5) return
      ctx.fillStyle = 'rgba(133, 158, 219, 0.9)'
      ctx.fill(pilePath(p, 1.5))
      ctx.fillStyle = 'rgba(255, 251, 244, 0.97)'
      ctx.fill(pilePath(p))
      // Warm highlight along the top where there is snow.
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = 'rgba(255, 219, 133, 0.55)'
      ctx.lineWidth = 1.3
      ctx.lineCap = 'round'
      ctx.beginPath()
      let open = false
      for (let i = 0; i < p.h.length; i++) {
        const x = p.x + (i + 0.5) * COL_W
        const y = p.y - p.h[i] - 0.4
        if (p.h[i] > 0.6) {
          if (open) ctx.lineTo(x, y)
          else ctx.moveTo(x, y)
          open = true
        } else open = false
      }
      ctx.stroke()
      ctx.restore()
    }

    // ------------------------------------------------------------ plow
    const startSweep = (p: Pile, now: number): void => {
      const list = agentsRef.current
      const s = PLOW_SCALE
      const startX = p.x + p.w + 30 * s
      const endX = p.x + 4 * s
      plow = {
        pile: p,
        x: startX,
        endX,
        speed: (startX - endX) / SWEEP_S,
        prevFront: startX - 42 * s,
        wave: 0,
        driver: list.length ? list[turn++ % list.length] : null,
        t: 0
      }
      lastSweep = now
    }

    const throwClumps = (x: number, y: number, n: number, dir: number, power = 1): void => {
      for (let i = 0; i < n && clumps.length < 90; i++) {
        clumps.push({
          x: x + rand(-3, 3),
          y: y - rand(0, 4),
          vx: dir * rand(70, 160) * power,
          vy: -rand(45, 110) * power,
          r: rand(0.9, 2.1),
          life: 0
        })
      }
    }

    const stepPlow = (dt: number): void => {
      if (!plow) return
      const pl = plow
      const p = pl.pile
      const s = PLOW_SCALE
      pl.t += dt
      if (!pl.fall) {
        pl.x = Math.max(pl.endX, pl.x - pl.speed * dt)
        const front = pl.x - 42 * s
        let gathered = 0
        // Zero every column the blade passed this frame.
        for (let i = 0; i < p.h.length; i++) {
          const cx = p.x + (i + 0.5) * COL_W
          if (cx <= pl.prevFront && cx > front) {
            gathered += p.h[i]
            if (p.h[i] > 0.4 && Math.random() < p.h[i] / 9) throwClumps(cx, p.y - p.h[i], 1, 1)
            p.h[i] = 0
          }
        }
        pl.prevFront = front
        pl.wave = Math.min(18, Math.max(0, pl.wave * (1 - 1.4 * dt) + gathered * 0.12))
        if (pl.x <= pl.endX) {
          // Off the end: dump the wave over the edge and tumble down.
          throwClumps(p.x, p.y - 3, 10, -1, 0.8)
          pl.fall = { t: 0, y: 0, vy: -60, rot: 0 }
        }
      } else {
        const f = pl.fall
        f.t += dt
        f.vy += GRAVITY * 0.6 * dt
        f.y += f.vy * dt
        f.rot -= 1.3 * dt
        pl.x -= 70 * dt
        pl.wave = Math.max(0, pl.wave - 30 * dt)
        if (f.t > 1.1) {
          plow = null
          for (let i = 0; i < p.h.length; i++) p.h[i] = 0
        }
      }
    }

    const rr = (x: number, y: number, w: number, h: number, r: number): void => {
      ctx.beginPath()
      ctx.roundRect(x - w / 2, y - h / 2, w, h, r)
      ctx.fill()
    }
    /** Draw the plow, facing left; local units follow a y-up truck 60 long. */
    const drawPlow = (pl: Plow, now: number): void => {
      const p = pl.pile
      const s = PLOW_SCALE
      const bounce = Math.floor(now / 0.09) % 2 ? 0.8 : -0.8
      const fall = pl.fall
      const dropY = fall ? fall.y : 0
      const alpha = fall ? Math.max(0, 1 - fall.t / 1.1) : Math.min(1, pl.t / 0.16)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(pl.x, p.y + dropY)
      if (fall) ctx.rotate(fall.rot)
      ctx.scale(-s, s) // face left
      const Y = (y: number): number => -(y + (fall ? 0 : bounce * 0.4))

      // Snow pushed ahead of the blade.
      if (pl.wave > 0.6) {
        const w = 18 + pl.wave * 1.5
        const h = 5 + pl.wave * 0.72
        ctx.fillStyle = 'rgba(255, 251, 244, 0.97)'
        ctx.beginPath()
        ctx.moveTo(37, Y(0))
        ctx.quadraticCurveTo(37 + w * 0.15, Y(h * 1.6), 37 + w, Y(0))
        ctx.closePath()
        ctx.fill()
      }
      ctx.fillStyle = '#2b2d31'
      rr(-4, Y(7), 60, 5, 2)
      // Bed (green cargo box with gold trim) and cab (red).
      ctx.fillStyle = '#1f6f3a'
      rr(-18, Y(16), 32, 16, 3.5)
      ctx.fillStyle = '#e0b341'
      rr(-18, Y(23), 32, 2.2, 1)
      ctx.fillStyle = '#c62828'
      rr(11, Y(19), 24, 22, 4.5)
      ctx.fillStyle = '#e0b341'
      rr(11, Y(9.5), 24, 1.8, 0.9)
      // Beacon with a pulsing glow.
      const on = Math.floor(now / 0.26) % 2 === 0
      ctx.fillStyle = on ? 'rgba(255, 166, 51, 0.95)' : 'rgba(255, 166, 51, 0.3)'
      if (on) {
        ctx.shadowColor = '#ffa633'
        ctx.shadowBlur = 8
      }
      rr(12, Y(32.5), 5.5, 4.2, 1.5)
      ctx.shadowBlur = 0
      // Plow arm and steel blade.
      ctx.fillStyle = '#8a8f98'
      rr(28, Y(6), 14, 3.5, 1)
      ctx.strokeStyle = '#b8bec8'
      ctx.lineWidth = 3
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(32, Y(18))
      ctx.quadraticCurveTo(41, Y(9), 39, Y(0.5))
      ctx.stroke()
      // Wheels, one turn per 0.45 s.
      const spin = (now / 0.45) * Math.PI * 2
      for (const wx of [-20, 14]) {
        ctx.fillStyle = '#18181b'
        ctx.beginPath()
        ctx.arc(wx, Y(5.5), 5.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#a1a1aa'
        ctx.beginPath()
        ctx.arc(wx, Y(5.5), 2.3, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#52525b'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(wx + Math.cos(spin) * 4.5, Y(5.5) + Math.sin(spin) * 4.5)
        ctx.lineTo(wx - Math.cos(spin) * 4.5, Y(5.5) - Math.sin(spin) * 4.5)
        ctx.stroke()
      }
      // Windshield: the driver sits behind it.
      const glass = { x: 15, y: Y(22) }
      ctx.fillStyle = '#b3e5fc'
      rr(glass.x, glass.y, 12, 10, 2)
      const m = ctx.getTransform()
      ctx.restore()
      // getTransform() includes the device-pixel scale; draw in CSS pixels.
      const pt = m.transformPoint(new DOMPoint(glass.x - 1, glass.y + 1))
      if (pl.driver) drawDriver(pl.driver, new DOMPoint(pt.x / dpr, pt.y / dpr), alpha)
    }

    /** The agent's hex avatar with a Santa hat (drawn unmirrored). */
    const drawDriver = (a: AgentView, pt: DOMPoint, alpha: number): void => {
      const r = 6.2
      const c = colorOf(a.id)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(pt.x, pt.y)
      ctx.beginPath()
      for (let i = 0; i < 6; i++) {
        const ang = Math.PI / 6 + (i * Math.PI) / 3
        ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r)
      }
      ctx.closePath()
      ctx.fillStyle = '#14231d'
      ctx.fill()
      ctx.strokeStyle = c
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.fillStyle = c
      ctx.font = '700 7px Nunito, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText((a.name.trim()[0] ?? '?').toUpperCase(), 0, 0.5)
      // Santa hat
      ctx.fillStyle = '#dc2626'
      ctx.beginPath()
      ctx.moveTo(-5, -4.5)
      ctx.quadraticCurveTo(-1, -12, 6, -9)
      ctx.lineTo(4, -4.5)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#f8fafc'
      ctx.beginPath()
      ctx.roundRect(-5.5, -5.8, 10.5, 2.6, 1.3)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(6.2, -9, 1.6, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // ------------------------------------------------------------ frame
    const drawFlake = (f: Flake, t: number): void => {
      if (f.sparkle) {
        const tw = 0.62 + 0.38 * Math.sin(4.2 * t + 3 * f.phase)
        const len = f.r * 2.2
        ctx.save()
        ctx.translate(f.x, f.y)
        ctx.rotate(f.phase + t * 0.3)
        ctx.strokeStyle = `rgba(255, 252, 242, ${f.a * tw})`
        ctx.lineWidth = Math.max(0.6, f.r * 0.35)
        ctx.beginPath()
        for (let k = 0; k < 3; k++) {
          const ang = (k * Math.PI) / 3
          ctx.moveTo(-Math.cos(ang) * len, -Math.sin(ang) * len)
          ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len)
        }
        ctx.stroke()
        ctx.restore()
        return
      }
      ctx.beginPath()
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(255, 252, 242, ${f.a})`
      ctx.fill()
    }

    let raf = 0
    let prev = performance.now()
    const tick = (ms: number): void => {
      const dt = Math.min((ms - prev) / 1000, 1 / 20)
      prev = ms
      const t = ms / 1000
      if (t - lastScan > 0.25) {
        scan()
        lastScan = t
      }
      const wind = (14 * Math.sin(0.11 * t) + 9 * Math.sin(0.37 * t + 1.3) + 6 * Math.sin(0.9 * t + 0.4)) * 0.6

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i]
        const py = f.y
        f.y += f.v * dt
        f.x += (wind * f.layer.wind + Math.sin(t * f.swayF + f.phase) * f.sway) * dt
        if (f.x < -40) f.x = W + 40
        if (f.x > W + 40) f.x = -40
        let landed = false
        if (f.layer.lands) {
          for (const p of piles.values()) {
            if (f.x < p.x || f.x >= p.x + p.w) continue
            const c = Math.floor((f.x - p.x) / COL_W)
            if (c >= p.h.length) continue
            const top = p.y - p.h[c]
            if (py < top && f.y >= top) {
              // The plow keeps its cleared lane clear while it works.
              if (!(plow && plow.pile === p && f.x > plow.x - 42 * PLOW_SCALE)) add(p, c, f.r * 0.9)
              landed = true
              break
            }
          }
        }
        if (landed || f.y > H + 10) flakes.splice(i, 1)
        else drawFlake(f, t)
      }
      for (let n = 0; flakes.length < target && n < 14; n++) flakes.push(spawn())

      for (let i = clumps.length - 1; i >= 0; i--) {
        const c = clumps[i]
        c.life += dt
        c.vy += GRAVITY * dt
        c.vx *= Math.max(0, 1 - 1.2 * dt)
        c.x += c.vx * dt
        c.y += c.vy * dt
        const a = Math.max(0, 1 - c.life / 1.4)
        if (a <= 0 || c.y > H) {
          clumps.splice(i, 1)
          continue
        }
        ctx.beginPath()
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 251, 244, ${a})`
        ctx.fill()
      }

      for (const p of piles.values()) {
        relax(p)
        drawPile(p)
      }
      if (drift && t - lastCheck > 1 && !plow) {
        lastCheck = t
        for (const p of piles.values()) {
          const f = fill(p)
          if (f >= SWEEP_FILL || (t - lastSweep > SWEEP_EVERY_S && f > 0.3)) {
            startSweep(p, t)
            break
          }
        }
      }
      stepPlow(dt)
      if (plow) drawPlow(plow, t)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
    }
  }, [drift])

  return <canvas ref={ref} className="pointer-events-none fixed inset-0 z-40 size-full" aria-hidden />
}
