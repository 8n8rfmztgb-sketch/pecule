import { AnnualCard, AssistantShortcuts, BriefingCard, SatisfactionCard } from '../components/AssistantCards'
// Page Assistant : la mascotte au centre, entourée des cartes de tes dépenses du mois.
// Touche une carte pour voir où est parti ton argent et fixer un plafond.
import { AnimatePresence, motion, useMotionValue, useTransform, animate } from 'framer-motion'
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { allBudgetStatus, alive, balancesSummary, monthTx, reimbursedFor, spendValue, spentByCategory, txInRange } from '../lib/finance'
import { generateInsights } from '../lib/coach'
import { keyDates } from '../lib/extras'
import { diffDays, fmtDate, uid } from '../lib/utils'
import { addDays, capitalize, fmt, monthKey, monthName, normalize, round2, startOfWeek, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Mascot, type Mood } from '../components/Mascot'
import { AssistantChat, moodOf } from '../components/AssistantOrb'
import { Button, Card, Money, Range, cx, haptic } from '../components/ui'

type CardItem = { id: string; name: string; icon?: string; color: string; amount: number; tone: 'bad' | 'warn' | 'good' | 'normal'; to?: string }

const SPOTS = [
  { left: '0%', top: '6%', rot: -9 },
  { right: '0%', top: '20%', rot: 9 },
  { left: '-2%', top: '50%', rot: -11 },
  { right: '-1%', top: '56%', rot: 8 },
  { left: '24%', top: '84%', rot: -4 },
  { right: '2%', top: '-2%', rot: 5 },
]

function useCards(): CardItem[] {
  const data = useData()
  return useMemo(() => {
    const t = today()
    const mk = monthKey(t)
    const statuses = allBudgetStatus(data, t, mk)
    const by = new Map([...spentByCategory(monthTx(data, mk)).entries()].filter(([, v]) => v > 0))
    for (const s of statuses) if (!by.has(s.budget.categoryId)) by.set(s.budget.categoryId, 0)
    const items: CardItem[] = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, v]) => {
      const c = data.categories.find((k) => k.id === id)
      const st = statuses.filter((s) => s.budget.categoryId === id)
      const tone = st.some((s) => s.state === 'over') ? 'bad' : st.some((s) => s.state === 'watch') ? 'warn' : 'normal'
      return { id, name: c?.name ?? 'Autres', icon: c?.icon, color: c?.color ?? '#9ca3af', amount: v, tone }
    })
    items.splice(Math.min(2, items.length), 0, { id: 'epargne', name: 'Épargne', icon: 'PiggyBank', color: '#34d399', amount: balancesSummary(data, t).savings, tone: 'good', to: '/epargne' })
    return items.slice(0, 6)
  }, [data])
}

export default function Assistant() {
  const data = useData()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const cat = params.get('cat')
  const cards = useCards()
  const insights = useMemo(() => generateInsights(data), [data])
  const [thinking, setThinking] = useState(false)
  const mood: Mood = thinking ? 'neutral' : moodOf(insights)
  const top = insights[0]
  const open = (c: CardItem) => {
    haptic(8)
    if (c.to) nav(c.to)
    else setParams({ cat: c.id })
  }

  return (
    <div className="safe-top pb-nav mx-auto min-h-full max-w-xl px-4">
      <AnimatePresence mode="wait" initial={false}>
        {cat ? (
          <motion.div key="detail" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.3 }}>
            <CategoryDetail id={cat} onBack={() => nav(-1)} />
          </motion.div>
        ) : (
          <motion.div key="home" initial={{ opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.3 }}>
            <div className="flex items-center justify-between pt-2">
              <button aria-label="Retour" onClick={() => nav(-1)} className="press glass grid h-10 w-10 place-items-center rounded-full"><Icon name="ChevronLeft" size={20} /></button>
              <span className="text-[13px] font-semibold text-muted">{capitalize(monthName(monthKey(today())))}</span>
              <span className="h-10 w-10" />
            </div>
            <div className="mt-2 text-center">
              <p className="text-[16px] font-semibold">Salut{data.settings.firstName ? ` ${data.settings.firstName}` : ''} 👋</p>
              <h1 className="mx-auto mt-1 max-w-[300px] text-[22px] font-bold leading-tight tracking-tight">Voici ce que ton argent a fait ce mois-ci !</h1>
            </div>

            <div className="relative mx-auto mt-2 h-[430px] w-full max-w-[380px]">
              <div className="absolute left-1/2 top-[4%] -translate-x-1/2"><Mascot mood={mood} height={390} /></div>
              {cards.map((c, i) => {
                const s = SPOTS[i]
                return (
                  <motion.button key={c.id} onClick={() => open(c)}
                    initial={{ opacity: 0, scale: 0.6, rotate: 0 }} animate={{ opacity: 1, scale: 1, rotate: s.rot, y: [0, -6, 0] }}
                    transition={{ opacity: { delay: 0.15 + i * 0.08 }, scale: { type: 'spring', stiffness: 260, damping: 16, delay: 0.15 + i * 0.08 }, rotate: { delay: 0.15 + i * 0.08 }, y: { duration: 3 + i * 0.4, repeat: Infinity, ease: 'easeInOut', delay: i * 0.3 } }}
                    whileTap={{ scale: 0.92 }}
                    style={{ left: s.left, right: s.right, top: s.top }}
                    className="absolute flex items-center gap-2 rounded-2xl bg-[var(--surface-solid)] px-3 py-2 text-left shadow-[0_10px_28px_-10px_rgba(0,0,0,.35)] ring-1 ring-line">
                    <span className="grid h-8 w-8 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${c.color} 18%, transparent)`, color: c.color }}><Icon name={c.icon} size={16} /></span>
                    <span>
                      <span className="block text-[12.5px] font-semibold leading-tight">{c.name.length > 14 ? c.name.slice(0, 13) + '…' : c.name}</span>
                      <Money value={c.amount} decimals={false} className={cx('block text-[15px] font-bold', c.tone === 'bad' && 'text-bad', c.tone === 'warn' && 'text-warn', c.tone === 'good' && 'text-good', c.tone === 'normal' && 'text-[color:var(--accent-3)]')} />
                    </span>
                  </motion.button>
                )
              })}
            </div>
            <p className="text-center text-[13px] text-muted">Touche une carte pour voir où est parti ton argent</p>

            {top && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }} className="glass relative mt-5 rounded-[22px] p-4">
                <span className="absolute -top-2 left-1/2 h-4 w-4 -translate-x-1/2 rotate-45 border-l border-t border-line bg-[var(--surface)]" />
                <p className="text-[15px] font-semibold">{top.title}</p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-muted">{top.body}</p>
                {top.action && <button onClick={() => nav(top.action!.to)} className="mt-2 text-[13px] font-semibold text-accent">{top.action.label} →</button>}
              </motion.div>
            )}

            <BriefingCard />
            <SatisfactionCard />
            <AnnualCard />
            <KeyDates />
            <AssistantShortcuts />

            <div className="mt-6"><AssistantChat onGo={(to) => nav(to)} onThinking={setThinking} /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function KeyDates() {
  const data = useData()
  const update = useStore((s) => s.updateSettings)
  const t = today()
  const list = useMemo(() => keyDates(data, t).slice(0, 8), [data, t])
  const [adding, setAdding] = useState(false)
  const [label, setLabel] = useState('')
  const [date, setDate] = useState('')
  const add = () => {
    if (!label.trim() || !date) return
    update({ keyDates: [...(data.settings.keyDates ?? []), { id: uid(), label: label.trim(), date }] })
    setLabel(''); setDate(''); setAdding(false)
  }
  return (
    <div className="mt-6">
      <div className="mb-2.5 flex items-center justify-between px-1">
        <h2 className="text-[15px] font-semibold">Dates clés</h2>
        <button onClick={() => setAdding(!adding)} className="flex items-center gap-1 text-[13px] font-semibold text-accent"><Icon name="Plus" size={15} />Ajouter</button>
      </div>
      <AnimatePresence>
        {adding && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="glass mb-2.5 flex flex-wrap gap-2 rounded-[20px] p-3">
              <input className="field min-w-0 flex-[2_1_160px] !py-2 text-[14px]" placeholder="Ex. Fin de la période d’essai" value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
              <input type="date" className="field flex-[1_1_120px] !py-2 text-[14px]" value={date} min={t} onChange={(e) => setDate(e.target.value)} />
              <Button size="sm" onClick={add} disabled={!label.trim() || !date}>OK</Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="glass divide-y divide-[var(--line)] overflow-hidden rounded-[22px]">
        {list.length === 0 && <p className="p-4 text-[14px] text-muted">Aucune date à venir.</p>}
        {list.map((k) => {
          const n = diffDays(t, k.date)
          return (
            <div key={k.id + k.date} className="flex items-center gap-3 px-3.5 py-3">
              <div className="w-12 shrink-0 rounded-xl bg-surface-2 py-1 text-center">
                <p className="text-[16px] font-bold leading-tight">{Number(k.date.slice(8))}</p>
                <p className="text-[10px] font-semibold uppercase text-muted">{fmtDate(k.date, 'day').split(' ')[1]}</p>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold leading-snug">{k.label}</p>
                <p className="text-[12px] leading-snug text-muted">{n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : `Dans ${n} jours`}{k.detail ? ` · ${k.detail}` : ''}</p>
              </div>
              {k.custom && <button aria-label="Supprimer" onClick={() => update({ keyDates: (data.settings.keyDates ?? []).filter((x) => x.id !== k.id) })} className="text-faint"><Icon name="X" size={16} /></button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function quip(state: 'over' | 'watch' | 'ok' | 'none', name: string) {
  if (state === 'over') return `Oups… un peu trop de ${name.toLowerCase()} ce mois-ci.`
  if (state === 'watch') return 'Ok… on approche de la limite, on lève le pied ?'
  if (state === 'ok') return 'Tout est sous contrôle, bien joué !'
  return 'Pas encore de budget ici : on fixe un plafond ?'
}

function CategoryDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const data = useData()
  const nav = useNavigate()
  const { upsert, toast, setCelebrate } = useStore.getState()
  const t = today()
  const mk = monthKey(t)
  const c = data.categories.find((k) => k.id === id)
  const name = c?.name ?? 'Autres'
  const txs = monthTx(data, mk).filter((x) => x.kind === 'expense' && (x.categoryId ?? 'none') === id)
  const back = sum(txs.map((x) => reimbursedFor(data, x.id)))
  const total = round2(sum(monthTx(data, mk).filter((x) => (x.categoryId ?? 'none') === id).map(spendValue)))
  const st = allBudgetStatus(data, t, mk).filter((s) => s.budget.categoryId === id)
  const state: 'over' | 'watch' | 'ok' | 'none' = !st.length ? 'none' : st.some((s) => s.state === 'over') ? 'over' : st.some((s) => s.state === 'watch') ? 'watch' : 'ok'
  const mood: Mood = state === 'over' ? 'worried' : state === 'watch' ? 'neutral' : 'happy'

  // Regroupement par commerçant / libellé
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; v: number }>()
    for (const x of txs) {
      const label = x.description || x.subcategory || name
      const k = normalize(label)
      const g = m.get(k) ?? { label, v: 0 }
      g.v = round2(g.v + x.amount - reimbursedFor(data, x.id))
      m.set(k, g)
    }
    return [...m.values()].sort((a, b) => b.v - a.v)
  }, [txs.length, total])
  const max = Math.max(1, ...groups.map((g) => g.v))
  const palette = ['#f87171', '#fbbf24', '#c2703d', '#2dd4bf', '#fb923c', '#a78bfa', '#60a5fa']

  // Plafond conseillé : 80 % de la moyenne hebdomadaire des 4 dernières semaines
  const last4 = sum(txInRange(data, addDays(t, -27), t).filter((x) => x.categoryId === id).map(spendValue))
  const suggested = Math.max(5, Math.round((last4 / 4) * 0.8 / 5) * 5)
  const [cap, setCap] = useState(suggested)
  const nextMonday = addDays(startOfWeek(t), 7)

  const confirm = () => {
    upsert('challenges', { type: 'spend_cap', categoryId: id, title: `${name} : ${cap} € max la semaine prochaine`, description: `Plafond fixé avec l’assistant pour la semaine du ${nextMonday.slice(8)}/${nextMonday.slice(5, 7)}.`, startDate: nextMonday, endDate: addDays(nextMonday, 6), target: cap } as any)
    haptic(20)
    setCelebrate({ title: 'Plafond fixé !', subtitle: `${name} : ${fmt(cap, { decimals: false })} maximum la semaine prochaine. Je te préviens si tu t’en approches.` })
  }

  return (
    <div className="pt-2">
      <div className="flex items-center gap-3">
        <button aria-label="Retour" onClick={onBack} className="press glass grid h-10 w-10 shrink-0 place-items-center rounded-full"><Icon name="ChevronLeft" size={20} /></button>
        <div className="min-w-0 flex-1 pr-10 text-center">
          <h1 className="truncate text-[20px] font-bold tracking-tight">{name} – <Money value={total} decimals={false} /></h1>
          <p className="text-[13px] italic text-muted">{quip(state, name)}</p>
          {back > 0 && <p className="text-[12px] font-semibold text-good">Dont <Money value={back} /> remboursés par tes amis</p>}
        </div>
      </div>
      <div className="mx-auto mt-2 flex justify-center"><Mascot mood={mood} height={250} holding={c?.icon ?? 'CircleEllipsis'} holdColor={c?.color} /></div>

      <Card className="-mt-6 relative">
        <p className="mb-3 text-[15px] font-bold">Détail des dépenses</p>
        {groups.length === 0 && <p className="text-[14px] text-muted">Aucune dépense dans cette catégorie ce mois-ci.</p>}
        <div className="space-y-3.5">
          {groups.slice(0, 8).map((g, i) => (
            <div key={g.label} className="flex items-center gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${c?.color ?? '#999'} 16%, transparent)`, color: c?.color }}><Icon name={c?.icon} size={15} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-2 text-[14px] font-semibold"><span className="truncate">{g.label}</span><Money value={g.v} /></div>
                <div className="mt-1.5 h-2 rounded-full bg-surface-2"><motion.div initial={{ width: 0 }} animate={{ width: `${(g.v / max) * 100}%` }} transition={{ duration: 0.8, delay: i * 0.06 }} className="h-2 rounded-full" style={{ background: palette[i % palette.length] }} /></div>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="mt-3">
        <p className="text-center text-[15px] font-bold">Plafonner la semaine prochaine</p>
        <p className="mt-1 text-center text-[13px] text-muted">Conseillé : {fmt(suggested, { decimals: false })} ({last4 > 0 ? '80 % de ta moyenne récente' : 'montant de départ'})</p>
        <div className="mt-4 flex items-baseline justify-between"><span className="text-[13px] text-muted">Plafond</span><span className="num text-[22px] font-bold">{cap} €</span></div>
        <div className="mt-2"><Range value={cap} min={5} max={Math.max(100, suggested * 3)} step={5} onChange={setCap} /></div>
        <SlideToConfirm label="Glisse pour fixer le plafond" onConfirm={confirm} />
        <Button variant="ghost" className="mt-1 w-full" onClick={() => nav('/budgets')}>Ou ajuster le budget mensuel</Button>
      </Card>
    </div>
  )
}

/** Bouton « glisser pour confirmer » */
function SlideToConfirm({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const track = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const [done, setDone] = useState(false)
  const width = () => (track.current?.clientWidth ?? 300) - 56
  const fill = useTransform(x, (v) => v + 56)
  const textOpacity = useTransform(x, [0, 120], [1, 0])
  return (
    <div ref={track} className="relative mt-5 h-14 overflow-hidden rounded-full" style={{ background: 'linear-gradient(90deg, #f97362, #fb923c)' }}>
      <motion.div className="absolute inset-y-0 left-0 rounded-full bg-white/20" style={{ width: fill }} />
      <motion.span style={{ opacity: textOpacity }} className="pointer-events-none absolute inset-0 grid place-items-center text-[15px] font-semibold text-white">{done ? 'Plafond fixé ✓' : label}</motion.span>
      <motion.button type="button" aria-label={label} drag={done ? false : 'x'} dragConstraints={track} dragElastic={0} dragMomentum={false} style={{ x }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !done) { setDone(true); onConfirm() } }}
        onDragEnd={() => {
          if (x.get() > width() * 0.85) { animate(x, width(), { duration: 0.15 }); setDone(true); onConfirm() }
          else animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 })
        }}
        className="absolute left-1 top-1 grid h-12 w-12 place-items-center rounded-full bg-white text-[#f97362] shadow-md">
        <Icon name={done ? 'Check' : 'ArrowRight'} size={22} />
      </motion.button>
    </div>
  )
}
