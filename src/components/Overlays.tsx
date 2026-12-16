import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { useStore } from '../lib/store'
import { Icon } from './icons'
import { Button, cx, spring } from './ui'
import { Mascot } from './Mascot'

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  const dismiss = useStore((s) => s.dismissToast)
  // Rendu dans <body> pour passer au-dessus des feuilles ouvertes (sinon « Annuler » n'est pas touchable)
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[90] flex flex-col items-center gap-2 px-4 pt-[max(env(safe-area-inset-top),12px)]">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.95 }}
            transition={spring}
            className="glass pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl px-4 py-3"
            onClick={() => dismiss(t.id)}
          >
            <span className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-full', t.tone === 'error' ? 'bg-bad/15 text-bad' : t.tone === 'info' ? 'bg-accent/15 text-accent' : 'bg-good/15 text-good')}>
              <Icon name={t.tone === 'error' ? 'CircleAlert' : t.tone === 'info' ? 'Bell' : 'Check'} size={16} />
            </span>
            <span className="flex-1 text-[14px] font-medium">{t.text}</span>
            {t.undo && (
              <button className="text-[13px] font-semibold text-accent" onClick={(e) => { e.stopPropagation(); t.undo!(); dismiss(t.id) }}>Annuler</button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  )
}

/** Confettis légers en canvas (aucune dépendance) */
function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = innerWidth * dpr
    c.height = innerHeight * dpr
    ctx.scale(dpr, dpr)
    const css = getComputedStyle(document.documentElement)
    const colors = [css.getPropertyValue('--accent'), css.getPropertyValue('--accent-2'), css.getPropertyValue('--accent-3'), '#fbbf24', '#ffffff']
    const parts = Array.from({ length: 140 }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 80,
      y: innerHeight * 0.42,
      vx: (Math.random() - 0.5) * 13,
      vy: -Math.random() * 15 - 4,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      w: 6 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      c: colors[Math.floor(Math.random() * colors.length)].trim() || '#fff',
    }))
    let raf = 0
    let t = 0
    const tick = () => {
      t++
      ctx.clearRect(0, 0, innerWidth, innerHeight)
      for (const p of parts) {
        p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r)
        ctx.globalAlpha = Math.max(0, 1 - t / 160)
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore()
      }
      if (t < 170) raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 h-full w-full" />
}

export function Celebration() {
  const c = useStore((s) => s.celebrate)
  const set = useStore((s) => s.setCelebrate)
  const enabled = useStore((s) => s.data?.settings.gamification ?? true)
  useEffect(() => {
    if (!c) return
    try { navigator.vibrate?.([20, 40, 20]) } catch { /* */ }
  }, [c])
  return (
    <AnimatePresence>
      {c && enabled && (
        <motion.div className="fixed inset-0 z-[85] grid place-items-center p-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={() => set(null)} />
          <Confetti />
          <motion.div initial={{ scale: 0.6, y: 30, opacity: 0 }} animate={{ scale: 1, y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            className="relative w-full max-w-xs rounded-[28px] bg-[var(--surface-solid)] p-6 text-center shadow-2xl ring-1 ring-line">
            <motion.div initial={{ y: 30, scale: 0.6 }} animate={{ y: 0, scale: 1 }} transition={{ delay: 0.1, type: 'spring', stiffness: 260, damping: 13 }}
              className="-mt-24 mb-2 flex justify-center">
              <Mascot mood="party" holding="Trophy" holdColor="#f59e0b" height={170} />
            </motion.div>
            <p className="text-[20px] font-bold tracking-tight">{c.title}</p>
            {c.subtitle && <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{c.subtitle}</p>}
            <Button className="mt-5 w-full" onClick={() => set(null)}>Merci !</Button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
