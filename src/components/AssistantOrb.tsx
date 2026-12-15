// Assistant : la tête de la mascotte flotte au-dessus de l'application, propose
// un conseil du moment et ouvre la page Assistant — 100 % local, sans clé API.
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { answerLocally, generateInsights, type Insight } from '../lib/coach'
import { savingsTips } from '../lib/tips'
import { today } from '../lib/utils'
import type { TransferAdvice } from '../lib/advisor'
import { Icon } from './icons'
import { MascotHead, type Mood } from './Mascot'
import { Badge, Pill, cx, haptic } from './ui'

const SEEN_KEY = 'pecule-orb-seen'
const HIDDEN_ON = ['/coach', '/assistant']

function readSeen(): string[] {
  try { const s = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); return s.day === today() ? s.ids : [] } catch { return [] }
}
function markSeen(id: string) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ day: today(), ids: [...readSeen(), id] })) } catch { /* stockage indisponible */ }
}

export function moodOf(insights: Insight[]): Mood {
  if (insights.some((i) => i.severity === 'danger')) return 'worried'
  if (insights.some((i) => i.severity === 'warning')) return 'neutral'
  return 'happy'
}

const ORB = 62
const EDGE = 8

function orbBounds() {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const safeTop = 60
  const minTop = safeTop + 40
  const maxTop = Math.max(minTop + 40, vh - 110 - ORB - 12)
  return { vw, minTop, maxTop }
}

export function AssistantOrb() {
  const data = useData()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const update = useStore((s) => s.updateSettings)
  const [bubble, setBubble] = useState<Insight | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const moved = useRef(false)
  const insights = useMemo(() => generateInsights(data), [data])
  const tips = useMemo(() => savingsTips(data), [data])
  const urgent = insights.filter((i) => i.severity === 'danger' || i.severity === 'warning')
  const mood = moodOf(insights)
  const pos = data.settings.orb ?? { side: 'right', y: 0.85, hidden: false }
  const hidden = HIDDEN_ON.includes(pathname) || pos.hidden
  // Mode discret : l'assistant n'apparaît que lorsqu'il a une information, puis repart
  const auto = (pos.mode ?? 'auto') === 'auto'
  const [peek, setPeek] = useState(false)
  const addOpen = useStore((s) => s.addSheet.open)
  const visible = !auto || Boolean(bubble) || peek

  // Position : collée au bord gauche ou droit, hauteur réglable (jamais en haut ni en bas)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const target = (side: 'left' | 'right', f: number, shown = true) => {
    const b = orbBounds()
    const inX = side === 'right' ? b.vw - ORB - EDGE : EDGE
    const outX = side === 'right' ? b.vw + 14 : -ORB - 14
    return { x: shown ? inX : outX, y: b.minTop + Math.min(1, Math.max(0, f)) * (b.maxTop - b.minTop) }
  }
  const first = useRef(true)
  useLayoutEffect(() => {
    const t = target(pos.side, pos.y, visible)
    if (first.current) { x.set(t.x); y.set(t.y); first.current = false }
    else { animate(x, t.x, { type: 'spring', stiffness: 260, damping: 24 }); animate(y, t.y, { type: 'spring', stiffness: 300, damping: 30 }) }
    const place = () => { const r = target(pos.side, pos.y, visible); x.set(r.x); y.set(r.y) }
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [pos.side, pos.y, hidden, visible])

  // Un coup d'œil (languette) se referme tout seul
  useEffect(() => {
    if (!peek || bubble) return
    const t = setTimeout(() => setPeek(false), 7000)
    return () => clearTimeout(t)
  }, [peek, bubble])

  // Une bulle de conseil apparaît d'elle-même, au plus une fois par conseil et par jour
  useEffect(() => {
    if (hidden || addOpen) return
    const seen = readSeen()
    const next = [...urgent, ...insights, ...tips].find((i) => !seen.includes(i.id))
    if (!next) return
    timer.current = setTimeout(() => { setBubble(next); markSeen(next.id); haptic(6) }, 2500)
    return () => clearTimeout(timer.current)
  }, [pathname, insights.length, hidden, addOpen])

  useEffect(() => {
    if (!bubble) return
    const t = setTimeout(() => setBubble(null), 10000)
    return () => clearTimeout(t)
  }, [bubble])

  if (hidden) return null
  const open = () => { if (moved.current) return; haptic(10); setBubble(null); nav('/assistant') }

  const onDragEnd = () => {
    const b = orbBounds()
    // Mode discret : glisser l'assistant vers le bord le renvoie
    if (auto && (x.get() < -ORB * 0.25 || x.get() > b.vw - ORB * 0.75)) {
      const side: 'left' | 'right' = x.get() < 0 ? 'left' : 'right'
      setBubble(null); setPeek(false)
      if (side !== pos.side) update({ orb: { ...pos, side } })
      else { const t = target(side, pos.y, false); animate(x, t.x, { type: 'spring', stiffness: 260, damping: 24 }) }
      setTimeout(() => { moved.current = false }, 60)
      return
    }
    const side: 'left' | 'right' = x.get() + ORB / 2 > b.vw / 2 ? 'right' : 'left'
    const f = Math.min(1, Math.max(0, (y.get() - b.minTop) / (b.maxTop - b.minTop)))
    const t = target(side, f)
    animate(x, t.x, { type: 'spring', stiffness: 420, damping: 30 })
    animate(y, t.y, { type: 'spring', stiffness: 420, damping: 30 })
    haptic(8)
    update({ orb: { ...pos, side, y: Math.round(f * 1000) / 1000 } })
    setTimeout(() => { moved.current = false }, 60)
  }

  const tabTop = target(pos.side, pos.y).y + ORB / 2 - 24
  return (
    <>
    <AnimatePresence>
      {auto && !visible && pos.tab !== false && (
        <motion.button key="tab" aria-label="Faire apparaître l’assistant" onClick={() => { haptic(8); setPeek(true) }} onPointerDown={() => setPeek(true)}
          initial={{ opacity: 0, x: pos.side === 'right' ? 10 : -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
          className="fixed z-40 flex h-12 w-5 items-center" style={{ top: tabTop, [pos.side]: 0, justifyContent: pos.side === 'right' ? 'flex-end' : 'flex-start' } as any}>
          <span className={cx('h-10 w-[6px] bg-accent/70 shadow', pos.side === 'right' ? 'rounded-l-full' : 'rounded-r-full')} />
        </motion.button>
      )}
    </AnimatePresence>
    <motion.div className="fixed left-0 top-0 z-40" style={{ x, y, width: ORB, height: ORB, touchAction: 'none' }}
      drag dragMomentum={false} dragElastic={0} onDragStart={() => { moved.current = true; setBubble(null) }} onDragEnd={onDragEnd}>
      <AnimatePresence>
        {bubble && (
          <motion.button
            initial={{ opacity: 0, scale: 0.85, x: pos.side === 'right' ? 16 : -16 }} animate={{ opacity: 1, scale: 1, x: 0 }} exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }} onClick={open}
            style={pos.side === 'right' ? { right: ORB + 6 } : { left: ORB + 6 }}
            className={cx('absolute top-1 w-[230px] bg-[var(--surface-solid)] ring-1 ring-line px-3.5 py-2.5 text-left shadow-xl', pos.side === 'right' ? 'rounded-[20px] rounded-tr-md' : 'rounded-[20px] rounded-tl-md')}>
            <p className="text-[13px] font-semibold leading-snug">{bubble.title}</p>
            <p className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">{bubble.body}</p>
          </motion.button>
        )}
      </AnimatePresence>
      <motion.button aria-label="Ouvrir l’assistant (glisser pour déplacer)" onClick={open}
        className="relative" initial={{ scale: 0 }} animate={{ scale: 1 }} whileTap={{ scale: 0.9 }} transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.4 }}>
        <MascotHead size={ORB} mood={mood} talking={Boolean(bubble)} />
        {urgent.length > 0 && <span className="absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-bad px-1 text-[10.5px] font-bold text-white ring-2 ring-[var(--bg)]">{urgent.length}</span>}
      </motion.button>
    </motion.div>
    </>
  )
}

const QUESTIONS = ['Où mettre mon épargne ?', 'Combien puis-je dépenser par jour ?', 'Puis-je acheter un vélo à 300 € ?', 'Combien de temps puis-je tenir sans revenus ?', 'Où part mon argent ?', 'Quel est mon score ?']

/** Questions-réponses et conseils de l'assistant (page Assistant) */
export function AssistantChat({ onGo, onThinking }: { onGo: (to: string) => void; onThinking?: (v: boolean) => void }) {
  const data = useData()
  const insights = useMemo(() => generateInsights(data), [data])
  const tips = useMemo(() => savingsTips(data), [data])
  const [tab, setTab] = useState<'now' | 'tips'>('now')
  const [answer, setAnswer] = useState<{ q: string; a: string } | null>(null)
  const [thinking, setThinking] = useState(false)
  const [q, setQ] = useState('')

  const ask = (question: string) => {
    if (!question.trim()) return
    setQ(''); setThinking(true); onThinking?.(true); setAnswer({ q: question, a: '' })
    setTimeout(() => {
      const nq = question.toLowerCase()
      const a = /placer|placement|livret|lep|mettre mon épargne|ou mettre|où mettre/.test(nq)
        ? savingsTips(data).slice(0, 3).map((t) => `• ${t.title} — ${t.body}`).join('\n\n')
        : answerLocally(question, data)
      setAnswer({ q: question, a }); setThinking(false); onThinking?.(false)
    }, 700)
  }
  const list = tab === 'now' ? insights : tips

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); ask(q) }} className="flex gap-2">
        <input className="field !rounded-full" placeholder="Pose-moi une question…" value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} enterKeyHint="send" />
        <button type="submit" aria-label="Demander" disabled={!q.trim()} className="press grad-accent grid h-12 w-12 shrink-0 place-items-center rounded-full text-white disabled:opacity-40"><Icon name="Send" size={18} /></button>
      </form>
      <div className="no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4">{QUESTIONS.map((s) => <Pill key={s} onClick={() => ask(s)}>{s}</Pill>)}</div>
      <AnimatePresence mode="wait">
        {answer && (
          <motion.div key={answer.q} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass mt-4 rounded-[20px] p-4">
            <p className="text-[12.5px] font-semibold text-accent">{answer.q}</p>
            {thinking ? (
              <div className="mt-2 flex gap-1">{[0, 1, 2].map((d) => <motion.span key={d} className="h-2 w-2 rounded-full bg-muted" animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 0.7, delay: d * 0.12 }} />)}</div>
            ) : (
              <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-relaxed">{answer.a.replace(/\*\*/g, '')}</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="mt-5 flex gap-2">
        <Pill active={tab === 'now'} onClick={() => setTab('now')}>Conseils du moment · {insights.length}</Pill>
        <Pill active={tab === 'tips'} onClick={() => setTab('tips')}>Épargne et frais · {tips.length}</Pill>
      </div>
      <div className="mt-3 space-y-2.5">
        {list.length === 0 && <p className="text-[14px] text-muted">Rien à signaler pour l’instant.</p>}
        {list.map((i, k) => {
          const c = i.severity === 'danger' ? 'var(--bad)' : i.severity === 'warning' ? 'var(--warn)' : i.severity === 'success' ? 'var(--good)' : 'var(--accent)'
          return (
            <motion.div key={i.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.04 }} className="glass flex gap-3 rounded-[20px] p-3.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${c} 15%, transparent)`, color: c }}><Icon name={i.icon} size={17} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-semibold leading-snug">{i.title}</p>
                <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{i.body}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  {i.action && <button onClick={() => onGo(i.action!.to)} className="text-[13px] font-semibold text-accent">{i.action.label} →</button>}
                  {i.impact ? <Badge tone="good">{i.impact} €/an</Badge> : null}
                </div>
              </div>
            </motion.div>
          )
        })}
      </div>
      <p className="pt-4 text-center text-[11.5px] leading-relaxed text-faint">Conseils calculés sur ton téléphone, sans IA ni clé API. Ils sont indicatifs et ne remplacent pas un conseiller financier ; vérifie les taux en vigueur sur service-public.fr.</p>
    </div>
  )
}

/** Bulle de l'assistant qui surgit pendant un virement vers l'épargne */
export function AdvisorBubble({ advice, onApply }: { advice: TransferAdvice | null; onApply?: (id: string) => void }) {
  return (
    <AnimatePresence>
      {advice && (
        <motion.div key={advice.title} initial={{ opacity: 0, y: 12, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 380, damping: 26 }} className="flex items-start gap-2.5">
          <div className="shrink-0"><MascotHead size={46} mood={advice.tone === 'warn' ? 'worried' : 'happy'} talking /></div>
          <div className={cx('min-w-0 flex-1 rounded-[20px] rounded-tl-md border p-3.5', advice.tone === 'warn' ? 'border-warn/30 bg-warn/10' : 'border-good/30 bg-good/10')}>
            <p className="text-[14px] font-semibold leading-snug">{advice.title}</p>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">{advice.body}</p>
            {advice.suggestAccountId && advice.suggestLabel && onApply && (
              <button type="button" onClick={() => { haptic(10); onApply(advice.suggestAccountId!) }} className="press grad-accent mt-2.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-white">
                {advice.suggestLabel}{advice.gain ? ` · +${advice.gain.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €/an` : ''}
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
