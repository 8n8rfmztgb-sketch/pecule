import { SpaceLinks } from '../components/SpaceLinks'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useData } from '../lib/store'
import { alive, occurrences } from '../lib/finance'
import { capitalize, daysInMonth, eachDay, fmtDate, monthKey, monthName, parseDate, shiftMonth, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Card, CatIcon, Money, Page, SectionTitle, cx } from '../components/ui'

type Ev = { date: string; kind: 'income' | 'subscription' | 'bill' | 'goal' | 'done'; title: string; amount?: number; icon?: string; color?: string; posted?: boolean }

const KIND = {
  income: { color: 'var(--good)', label: 'Revenus' },
  subscription: { color: '#a78bfa', label: 'Abonnements' },
  bill: { color: '#60a5fa', label: 'Prélèvements' },
  goal: { color: '#fbbf24', label: 'Échéances d’objectifs' },
  done: { color: 'var(--faint)', label: 'Réalisé' },
}

export default function CalendarPage() {
  const data = useData()
  const t = today()
  const [mk, setMk] = useState(monthKey(t))
  const [sel, setSel] = useState<string>(t.startsWith(mk) ? t : mk + '-01')

  const { events, grid, offset } = useMemo(() => {
    const d0 = parseDate(mk + '-01')
    const dim = daysInMonth(d0.getFullYear(), d0.getMonth())
    const from = mk + '-01'
    const to = `${mk}-${String(dim).padStart(2, '0')}`
    const posted = new Set(data.transactions.filter((x) => !x.deleted && x.recurringId).map((x) => `${x.recurringId}|${x.occurrence}`))
    const ev: Ev[] = []
    for (const r of alive(data.recurrings)) {
      for (const d of occurrences(r, from, to)) {
        if (r.skipped?.includes(d)) continue
        const cat = data.categories.find((c) => c.id === r.categoryId)
        ev.push({ date: d, kind: r.kind === 'income' ? 'income' : r.isSubscription ? 'subscription' : 'bill', title: r.name, amount: r.kind === 'income' ? r.amount : -r.amount, icon: r.icon ?? cat?.icon, color: r.color ?? cat?.color, posted: posted.has(`${r.id}|${d}`) })
      }
    }
    for (const g of alive(data.goals)) if (g.targetDate && g.targetDate >= from && g.targetDate <= to) ev.push({ date: g.targetDate, kind: 'goal', title: `Objectif : ${g.name}`, icon: g.icon, color: g.color })
    const by = new Map<string, Ev[]>()
    for (const e of ev) by.set(e.date, [...(by.get(e.date) ?? []), e])
    return { events: by, grid: eachDay(from, to), offset: (d0.getDay() + 6) % 7 }
  }, [data, mk])

  const dayEv = events.get(sel) ?? []
  const all = [...events.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  const inMonth = sum([...events.values()].flat().filter((e) => e.kind === 'income').map((e) => e.amount ?? 0))
  const outMonth = sum([...events.values()].flat().filter((e) => e.kind === 'bill' || e.kind === 'subscription').map((e) => e.amount ?? 0))

  return (
    <Page title="Calendrier" back>
      <SpaceLinks space="depenses" />
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <button aria-label="Mois précédent" onClick={() => setMk(shiftMonth(mk, -1))} className="press grid h-9 w-9 place-items-center rounded-full bg-surface-2"><Icon name="ChevronLeft" size={18} /></button>
          <span className="text-[16px] font-semibold">{capitalize(monthName(mk))}</span>
          <button aria-label="Mois suivant" onClick={() => setMk(shiftMonth(mk, 1))} className="press grid h-9 w-9 place-items-center rounded-full bg-surface-2"><Icon name="ChevronRight" size={18} /></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center">
          {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((d) => <span key={d} className="pb-1 text-[11px] font-medium text-faint">{d}</span>)}
          {Array.from({ length: offset }).map((_, i) => <span key={'o' + i} />)}
          {grid.map((d) => {
            const ev = events.get(d) ?? []
            const isSel = d === sel
            return (
              <motion.button key={d} whileTap={{ scale: 0.9 }} onClick={() => setSel(d)}
                className={cx('relative flex aspect-square flex-col items-center justify-center rounded-2xl text-[14px] font-semibold transition', isSel ? 'grad-accent text-white' : d === t ? 'bg-surface-2 text-accent' : '')}>
                {Number(d.slice(8))}
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {[...new Set(ev.map((e) => e.kind))].slice(0, 3).map((k) => <span key={k} className="h-1.5 w-1.5 rounded-full" style={{ background: isSel ? '#fff' : KIND[k].color }} />)}
                </span>
              </motion.button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1">
          {(['income', 'bill', 'subscription', 'goal'] as const).map((k) => <span key={k} className="flex items-center gap-1.5 text-[11.5px] text-muted"><span className="h-2 w-2 rounded-full" style={{ background: KIND[k].color }} />{KIND[k].label}</span>)}
        </div>
      </Card>

      <SectionTitle>{capitalize(fmtDate(sel, 'long'))}</SectionTitle>
      <Card className="!py-1.5">
        {dayEv.length === 0 && <p className="py-3 text-[14px] text-muted">Aucune échéance ce jour-là.</p>}
        {dayEv.map((e, i) => <EvRow key={i} e={e} first={i === 0} />)}
      </Card>

      <SectionTitle>Tout le mois</SectionTitle>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <Card className="!p-3"><p className="text-[12px] text-muted">Revenus prévus</p><Money value={inMonth} className="text-[18px] font-bold text-good" /></Card>
        <Card className="!p-3"><p className="text-[12px] text-muted">Prélèvements</p><Money value={outMonth} className="text-[18px] font-bold" /></Card>
      </div>
      <Card className="!py-1.5">
        {all.length === 0 && <p className="py-3 text-[14px] text-muted">Rien de prévu.</p>}
        {all.map(([d, evs], i) => (
          <div key={d} className={cx(i > 0 && 'border-t border-line')}>
            <p className="pt-2.5 text-[12px] font-semibold text-muted">{capitalize(fmtDate(d, 'long'))}</p>
            {evs.map((e, k) => <EvRow key={k} e={e} first />)}
          </div>
        ))}
      </Card>
    </Page>
  )
}

function EvRow({ e, first }: { e: Ev; first: boolean }) {
  return (
    <div className={cx('flex items-center gap-3 py-2.5', !first && 'border-t border-line')}>
      <CatIcon icon={e.icon} color={e.color ?? KIND[e.kind].color} size={34} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14.5px] font-medium">{e.title}</p>
        <p className="text-[12px]" style={{ color: KIND[e.kind].color }}>{KIND[e.kind].label.replace(/s$/, '').replace('Échéances d’objectif', 'Échéance')}{e.posted ? ' · enregistré ✓' : ''}</p>
      </div>
      {e.amount !== undefined && <Money value={e.amount} sign className={cx('text-[14.5px] font-semibold', e.amount > 0 && 'text-good')} />}
    </div>
  )
}
