// Écrans du copilote : disponible aujourd'hui, « Je peux me le permettre ? », météo financière,
// fiabilité des chiffres et pointage avec la banque. Tous les calculs viennent de lib/copilot.ts.

import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { useData, useStore } from '../lib/store'
import { canAfford, financialWeather, reliability, todayAllowance, type CalcLine, type Weather } from '../lib/copilot'
import { accountBalance, alive, isLiquid } from '../lib/finance'
import { fmt, fmtDate, nowIso, parseAmount, round2, today } from '../lib/utils'
import { Icon } from './icons'
import { Button, Card, Money, Sheet, cx, haptic } from './ui'

/** Détail d'un calcul, ligne par ligne */
export function CalcSheet({ open, onClose, title, intro, lines }: { open: boolean; onClose: () => void; title: string; intro?: string; lines: CalcLine[] }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {intro && <p className="mb-3 text-[13.5px] leading-relaxed text-muted">{intro}</p>}
      <div className="rounded-2xl bg-surface-2 p-1 ring-1 ring-line">
        {lines.map((l, i) => (
          <div key={i} className={cx('flex items-center justify-between gap-3 px-3 py-2.5 text-[14px]', l.sign === '=' ? 'border-t border-line font-bold' : '')}>
            <span className={l.sign === '=' ? '' : 'text-muted'}>{l.sign && l.sign !== '=' ? `${l.sign === '-' ? '−' : '+'} ` : ''}{l.label}</span>
            <Money value={l.value} className="num shrink-0" />
          </div>
        ))}
      </div>
    </Sheet>
  )
}

const WEATHER: Record<Weather, { icon: string; color: string; label: string }> = {
  sun: { icon: 'Sun', color: 'var(--good)', label: 'Confortable' },
  cloud: { icon: 'Cloud', color: 'var(--warn)', label: 'Sous ton seuil' },
  storm: { icon: 'CloudLightning', color: 'var(--bad)', label: 'Découvert' },
}

/** Les 30 prochains jours en un coup d'œil */
export function WeatherStrip({ onOpen }: { onOpen: () => void }) {
  const data = useData()
  const w = useMemo(() => financialWeather(data, today()), [data])
  // 30 jours regroupés en 10 cases de 3 jours : la pire météo de chaque bloc
  const blocks = Array.from({ length: 10 }, (_, i) => {
    const part = w.days.slice(i * 3, i * 3 + 3)
    const worst: Weather = part.some((d) => d.weather === 'storm') ? 'storm' : part.some((d) => d.weather === 'cloud') ? 'cloud' : 'sun'
    return { worst, from: part[0]?.date }
  })
  return (
    <button onClick={onOpen} className="press mt-3 w-full text-left" aria-label={`Météo financière : ${w.summary}`}>
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] font-semibold text-muted">Météo des 30 prochains jours</p>
        <Icon name="ChevronRight" size={14} className="text-faint" />
      </div>
      <div className="mt-1.5 flex gap-1">
        {blocks.map((b, i) => (
          <span key={i} className="grid h-8 flex-1 place-items-center rounded-lg bg-surface-2" style={{ color: WEATHER[b.worst].color }}>
            <Icon name={WEATHER[b.worst].icon} size={15} />
          </span>
        ))}
      </div>
      <p className="mt-1.5 text-[12.5px] leading-snug text-muted">{w.summary}</p>
    </button>
  )
}

export function WeatherSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const w = useMemo(() => financialWeather(data, today()), [data])
  return (
    <Sheet open={open} onClose={onClose} title="Météo financière">
      <p className="mb-3 text-[13.5px] leading-relaxed text-muted">Ton solde disponible prévu jour par jour : tes revenus et prélèvements connus, plus tes dépenses courantes estimées. Seuil d’alerte : {fmt(w.threshold, { decimals: false })}.</p>
      <div className="space-y-1">
        {w.days.map((d) => (
          <div key={d.date} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13.5px]">
            <span style={{ color: WEATHER[d.weather].color }}><Icon name={WEATHER[d.weather].icon} size={16} /></span>
            <span className="w-24 shrink-0 text-muted">{fmtDate(d.date, 'day')}</span>
            <span className="min-w-0 flex-1 truncate text-[12px] text-faint">{d.events.map((e) => `${e.label} ${e.amount > 0 ? '+' : ''}${fmt(e.amount)}`).join(' · ')}</span>
            <Money value={d.value} className={cx('num shrink-0 font-semibold', d.value < 0 && 'text-bad')} />
          </div>
        ))}
      </div>
    </Sheet>
  )
}

/** « Je peux me le permettre ? » */
export function AffordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const { openAdd, upsert, toast } = useStore.getState()
  const [price, setPrice] = useState('')
  const [name, setName] = useState('')
  const amount = parseAmount(price)
  const ok = Number.isFinite(amount) && amount > 0
  const res = useMemo(() => (ok ? canAfford(data, amount, today()) : null), [data, amount, ok])
  const tone = res?.verdict === 'oui' ? { c: 'var(--good)', t: 'Oui', i: 'CircleCheck' } : res?.verdict === 'oui_mais' ? { c: 'var(--warn)', t: 'Oui, mais…', i: 'CircleAlert' } : { c: 'var(--bad)', t: 'Mieux vaut attendre', i: 'Hourglass' }
  const close = () => { setPrice(''); setName(''); onClose() }
  return (
    <Sheet open={open} onClose={close} title="Je peux me le permettre ?">
      <div className="space-y-3">
        <div className="relative">
          <input autoFocus className="field num pr-9 text-[22px] font-bold" inputMode="decimal" placeholder="Prix" aria-label="Prix" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.,]/g, ''))} />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span>
        </div>
        <input className="field" placeholder="Quoi ? (facultatif)" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        {res && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl p-4 ring-1" style={{ background: `color-mix(in srgb, ${tone.c} 12%, transparent)`, borderColor: tone.c }}>
            <p className="flex items-center gap-2 text-[18px] font-bold" style={{ color: tone.c }}><Icon name={tone.i} size={20} />{tone.t}</p>
            <ul className="mt-2 space-y-1.5 text-[13.5px] leading-snug">
              {res.reasons.map((r, i) => <li key={i}>{r}</li>)}
              {res.verdict === 'attends' && <li className="font-semibold">{res.from ? `Possible à partir du ${fmtDate(res.from, 'day')} sans passer sous ton seuil.` : 'Pas possible dans les 60 prochains jours sans passer sous ton seuil.'}</li>}
              {res.verdict !== 'attends' && <li className="text-muted">Budget par jour d’ici la fin du mois : {fmt(res.perDayBefore)} → {fmt(res.newPerDay)}</li>}
              {res.timeText && <li className="text-muted">{res.timeText}</li>}
            </ul>
          </motion.div>
        )}
        {res && (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" icon="Star" onClick={() => {
              upsert('wishes', { name: name.trim() || 'Envie', price: round2(amount), status: 'waiting', decideAfter: new Date(Date.now() + 48 * 3600000).toISOString() } as any)
              haptic(10); toast('Ajouté à ta liste d’envies : on en reparle dans 48 h'); close()
            }}>Réfléchir 48 h</Button>
            <Button icon="ShoppingBag" onClick={() => { close(); openAdd({ kind: 'expense', preset: { amount: round2(amount), description: name.trim() || undefined } }) }}>Je l’achète</Button>
          </div>
        )}
        <p className="text-[11.5px] leading-snug text-faint">Calcul fait sur ton téléphone à partir de tes revenus, prélèvements et dépenses habituelles. C’est une estimation, pas une garantie.</p>
      </div>
    </Sheet>
  )
}

/** Fiabilité des chiffres + accès au pointage */
export function ReliabilitySheet({ open, onClose, onReconcile }: { open: boolean; onClose: () => void; onReconcile: () => void }) {
  const data = useData()
  const r = useMemo(() => reliability(data, today()), [data])
  return (
    <Sheet open={open} onClose={onClose} title={`Fiabilité des chiffres : ${r.level}`}>
      <div className="space-y-2">
        {r.reasons.map((x, i) => (
          <p key={i} className="flex gap-2 text-[14px] leading-snug"><Icon name={x.ok ? 'CircleCheck' : 'CircleAlert'} size={17} className={cx('mt-0.5 shrink-0', x.ok ? 'text-good' : 'text-warn')} />{x.text}</p>
        ))}
      </div>
      <Button className="mt-4 w-full" icon="ShieldCheck" onClick={() => { onClose(); onReconcile() }}>Pointer mes comptes avec ma banque</Button>
    </Sheet>
  )
}

/** Pointage : comparer chaque compte avec le solde affiché par la banque */
export function ReconcileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const { upsert, updateSettings, toast } = useStore.getState()
  const accounts = alive(data.accounts).filter((a) => isLiquid(a) && !a.archived && a.type !== 'especes')
  const [vals, setVals] = useState<Record<string, string>>({})
  const t = today()
  const rows = accounts.map((a) => {
    const app = round2(accountBalance(data, a, t))
    const bank = parseAmount(vals[a.id] ?? '')
    const has = Number.isFinite(bank)
    return { a, app, bank, has, diff: has ? round2(bank - app) : 0 }
  })
  const save = () => {
    let fixed = 0
    const at = nowIso()
    for (const r of rows) {
      if (!r.has) continue
      // L'écart est absorbé dans le solde de départ : l'historique des opérations ne change pas.
      // Chaque compte saisi est marqué « pointé » : la fiabilité se juge compte par compte.
      const drift = Math.abs(r.diff) >= 0.01
      upsert('accounts', { ...r.a, reconciledAt: at, ...(drift ? { initialBalance: round2((r.a.initialBalance ?? 0) + r.diff) } : {}) })
      if (drift) fixed++
    }
    updateSettings({ lastReconciledAt: nowIso() })
    haptic(12)
    toast(fixed ? `${fixed} compte${fixed > 1 ? 's' : ''} recalé${fixed > 1 ? 's' : ''} sur ta banque` : 'Tout correspond à ta banque 👌')
    setVals({}); onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Pointer mes comptes">
      <p className="mb-3 text-[13.5px] leading-relaxed text-muted">Ouvre l’app de ta banque et recopie le solde de chaque compte. S’il y a un écart, c’est souvent une opération oubliée : cherche-la d’abord, puis recale si besoin.</p>
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.a.id} className="rounded-2xl bg-surface-2 p-3 ring-1 ring-line">
            <div className="flex items-center justify-between text-[14px]"><span className="font-semibold">{r.a.name}</span><span className="text-muted">Pécule : <Money value={r.app} /></span></div>
            <input className="field num mt-2" inputMode="decimal" placeholder="Solde dans ta banque" aria-label={`Solde de ${r.a.name} dans ta banque`} value={vals[r.a.id] ?? ''}
              onChange={(e) => setVals({ ...vals, [r.a.id]: e.target.value.replace(/[^0-9.,-]/g, '') })} />
            {r.has && (Math.abs(r.diff) < 0.01
              ? <p className="mt-1.5 text-[12.5px] font-semibold text-good">Identique ✓</p>
              : <p className="mt-1.5 text-[12.5px] text-warn">Écart de {r.diff > 0 ? '+' : ''}{fmt(r.diff)} : {r.diff < 0 ? 'une dépense oubliée ?' : 'un revenu ou remboursement oublié ?'} Valider recalera le compte.</p>)}
          </div>
        ))}
      </div>
      <Button className="mt-4 w-full" icon="Check" onClick={save}>Valider le pointage</Button>
    </Sheet>
  )
}

/** Carte de l'accueil : disponible aujourd'hui + raccourcis du copilote */
export function TodayCard() {
  const data = useData()
  const a = useMemo(() => todayAllowance(data, today()), [data])
  const rel = useMemo(() => reliability(data, today()), [data])
  const [sheet, setSheet] = useState<null | 'calc' | 'afford' | 'weather' | 'rel' | 'reconcile'>(null)
  const relColor = rel.level === 'bonne' ? 'var(--good)' : rel.level === 'moyenne' ? 'var(--warn)' : 'var(--bad)'
  return (
    <>
      <Card className="mt-3 !p-4">
        <div className="flex items-start justify-between gap-3">
          <button onClick={() => setSheet('calc')} className="press text-left" aria-label="Voir le détail du calcul">
            <p className="text-[12.5px] font-semibold text-muted">{a.over ? 'Dépassement aujourd’hui' : 'Tu peux dépenser aujourd’hui'}</p>
            <Money value={Math.abs(a.allowance)} className={cx('num mt-0.5 block text-[30px] font-bold leading-none tracking-tight', a.over && 'text-bad')} />
            {a.limitedBy === 'cash' && <p className="mt-1 text-[12px] leading-snug text-warn">Limité par ton argent disponible {a.cash.nextIncome ? `jusqu’au ${fmtDate(a.cash.nextIncome.date, 'day')}` : 'jusqu’à la fin du mois'} (budget : {fmt(a.budgetPerDay)}/jour)</p>}
            <p className="mt-1 flex items-center gap-1 text-[12px] text-faint"><Icon name="Calculator" size={12} /> Voir le calcul</p>
          </button>
          <button onClick={() => setSheet('rel')} className="press flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-line" aria-label={`Fiabilité ${rel.level}`}>
            <span className="h-2 w-2 rounded-full" style={{ background: relColor }} />Fiabilité {rel.level}
          </button>
        </div>
        <Button className="mt-3 w-full" icon="ShoppingBag" onClick={() => setSheet('afford')}>Je peux me le permettre ?</Button>
        <WeatherStrip onOpen={() => setSheet('weather')} />
      </Card>
      <CalcSheet open={sheet === 'calc'} onClose={() => setSheet(null)} title="Disponible aujourd’hui" intro="Ce que tu peux dépenser aujourd’hui sans toucher à tes prélèvements à venir ni à ton épargne prévue." lines={a.lines} />
      <AffordSheet open={sheet === 'afford'} onClose={() => setSheet(null)} />
      <WeatherSheet open={sheet === 'weather'} onClose={() => setSheet(null)} />
      <ReliabilitySheet open={sheet === 'rel'} onClose={() => setSheet(null)} onReconcile={() => setTimeout(() => setSheet('reconcile'), 250)} />
      <ReconcileSheet open={sheet === 'reconcile'} onClose={() => setSheet(null)} />
    </>
  )
}

