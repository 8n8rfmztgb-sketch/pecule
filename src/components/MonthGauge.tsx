// Frise du mois : jours écoulés + budget consommé, couleur du vert au rouge.
import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useData } from '../lib/store'
import { monthGauge } from '../lib/extras'
import { fmt, today } from '../lib/utils'
import { haptic, useHidden } from './ui'

export function MonthGauge() {
  const data = useData()
  const hidden = useHidden()
  const g = useMemo(() => monthGauge(data, today()), [data])
  const [open, setOpen] = useState(false)
  const ticks = [1, 5, 10, 15, 20, 25, g.dim]
  const pos = (day: number) => ((day - 1) / (g.dim - 1)) * 100
  const label = g.status === 'good' ? 'Dans le rythme' : g.status === 'watch' ? 'Un peu rapide' : 'Attention'
  return (
    <button type="button" onClick={() => { haptic(4); setOpen(!open) }} aria-label={`Frise du mois : jour ${g.day} sur ${g.dim}, ${Math.round(g.spentPct * 100)} % du budget utilisé`} className="block w-full pb-1 pt-2 text-left">
      <div className="mb-1.5 flex items-center justify-between text-[11.5px] font-semibold">
        <span className="text-muted">Jour {g.day} / {g.dim}</span>
        <span className="flex items-center gap-1.5" style={{ color: g.color }}>
          <span className="h-2 w-2 rounded-full" style={{ background: g.color }} />{label} · {Math.round(g.spentPct * 100)} % du budget
        </span>
      </div>
      <div className="relative h-3.5">
        {/* piste */}
        <div className="absolute inset-0 rounded-full bg-surface-2 ring-1 ring-line" />
        {/* budget consommé */}
        <motion.div className="absolute inset-y-0 left-0 rounded-full" initial={{ width: 0 }} animate={{ width: `${Math.min(100, g.spentPct * 100)}%`, background: g.color }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
        {/* échéances à venir */}
        {g.events.map((e, i) => (
          <span key={i} className="absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--bg)]" style={{ left: `${pos(e.day)}%`, background: e.kind === 'income' ? 'var(--good)' : 'var(--ink)' }} />
        ))}
        {/* aujourd'hui */}
        <motion.div className="absolute -top-1 bottom-[-4px] w-[3px] -translate-x-1/2 rounded-full bg-ink" initial={{ left: '0%' }} animate={{ left: `${pos(g.day)}%` }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
      </div>
      <div className="relative mt-1 h-3.5 text-[10px] font-medium text-faint">
        {ticks.map((t) => (
          <span key={t} className={t === 1 ? 'absolute' : t === g.dim ? 'absolute -translate-x-full' : 'absolute -translate-x-1/2'} style={{ left: `${pos(t)}%` }}>{t === g.dim ? 'Fin' : t}</span>
        ))}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-surface-2 py-1.5"><p className="text-[10.5px] text-muted">Mois écoulé</p><p className="num text-[13px] font-bold">{Math.round(g.elapsed * 100)} %</p></div>
              <div className="rounded-xl bg-surface-2 py-1.5"><p className="text-[10.5px] text-muted">Dépensé</p><p className="num text-[13px] font-bold">{hidden ? '•••' : fmt(g.spent, { decimals: false })}</p></div>
              <div className="rounded-xl bg-surface-2 py-1.5"><p className="text-[10.5px] text-muted">Enveloppe</p><p className="num text-[13px] font-bold">{hidden ? '•••' : fmt(g.allowance, { decimals: false })}</p></div>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-muted">Enveloppe = revenus − charges fixes − épargne visée. Points : ● prélèvement · <span className="text-good">●</span> revenu à venir.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </button>
  )
}
