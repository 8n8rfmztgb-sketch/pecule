import { SpaceLinks } from '../components/SpaceLinks'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useData } from '../lib/store'
import { reimbursedFor, spendValue, spentByCategory, alive, balancesSummary, expensesOf, incomeOf, monthlyPlan, monthlySeries, txInRange } from '../lib/finance'
import { addMonths, capitalize, daysInMonth, diffDays, eachDay, fmt, fmtDate, monthEnd, monthKey, monthName, monthShort, parseDate, pct, round2, shiftMonth, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { compareThreeMonths } from '../lib/extras'
import { Card, CatIcon, Empty, Money, Page, Pill, SectionTitle, Sheet, cx, useHidden } from '../components/ui'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ChartTooltip, ComposedChart, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, axisProps, compactEur, Legend } from '../components/charts'

type P = 'month' | 'prev' | '3m' | '6m' | 'year' | '12m'
const PERIODS: Array<{ v: P; l: string }> = [{ v: 'month', l: 'Ce mois' }, { v: 'prev', l: 'Mois dernier' }, { v: '3m', l: '3 mois' }, { v: '6m', l: '6 mois' }, { v: 'year', l: 'Cette année' }, { v: '12m', l: '12 mois' }]

export default function Stats() {
  const data = useData()
  const hidden = useHidden()
  const t = today()
  const cur = monthKey(t)
  const [p, setP] = useState<P>('month')
  const [catDetail, setCatDetail] = useState<string | null>(null)
  const [activeSlice, setActiveSlice] = useState<number | null>(null)
  const [calMonth, setCalMonth] = useState(cur)
  const [dayDetail, setDayDetail] = useState<string | null>(null)

  const [from, to] = useMemo(() => {
    if (p === 'month') return [cur + '-01', t]
    if (p === 'prev') { const m = shiftMonth(cur, -1); return [m + '-01', monthEnd(m + '-01')] }
    if (p === '3m') return [shiftMonth(cur, -2) + '-01', t]
    if (p === '6m') return [shiftMonth(cur, -5) + '-01', t]
    if (p === 'year') return [t.slice(0, 4) + '-01-01', t]
    return [shiftMonth(cur, -11) + '-01', t]
  }, [p, cur, t])

  const txs = useMemo(() => txInRange(data, from, to), [data, from, to])
  const exp = txs.filter((x) => x.kind === 'expense')
  const totalExp = expensesOf(txs)
  const totalInc = incomeOf(txs)
  const nDays = Math.max(1, diffDays(from, to) + 1)
  const byCat = useMemo(() => {
    const m = spentByCategory(txs)
    return [...m.entries()].filter(([, v]) => v > 0).map(([id, v]) => {
      const c = data.categories.find((c) => c.id === id)
      return { id, name: c?.name ?? 'Sans catégorie', value: v, color: c?.color ?? '#9ca3af', icon: c?.icon }
    }).sort((a, b) => b.value - a.value)
  }, [txs, data.categories])
  const top = [...exp].sort((a, b) => b.amount - a.amount).slice(0, 5)
  const series = useMemo(() => monthlySeries(data, 12), [data])
  const cmp = useMemo(() => compareThreeMonths(data, t), [data, t])
  const hasData = series.some((m) => m.income || m.expenses)

  // Comparaison annuelle : année en cours vs précédente
  const yearCmp = useMemo(() => {
    const y = Number(t.slice(0, 4))
    return Array.from({ length: 12 }, (_, i) => {
      const m = String(i + 1).padStart(2, '0')
      const a = txInRange(data, `${y}-${m}-01`, monthEnd(`${y}-${m}-01`))
      const b = txInRange(data, `${y - 1}-${m}-01`, monthEnd(`${y - 1}-${m}-01`))
      return { m: monthShort(`${y}-${m}`), [String(y)]: `${y}-${m}` <= cur ? expensesOf(a) : null, [String(y - 1)]: expensesOf(b) }
    })
  }, [data, t, cur])
  const y = t.slice(0, 4)
  const py = String(Number(y) - 1)

  // Prévisions sur 12 mois selon le plan actuel
  const forecast = useMemo(() => {
    const plan = monthlyPlan(data)
    const bal = balancesSummary(data)
    const incomes = alive(data.recurrings).filter((r) => r.kind === 'income' && r.active)
    const out = []
    let nw = bal.netWorth
    for (let i = 0; i <= 12; i++) {
      const mk = shiftMonth(cur, i)
      const inc = sum(incomes.filter((r) => !r.endDate || r.endDate >= mk + '-01').map((r) => r.amount))
      const net = inc - plan.fixed - plan.budgets - plan.other
      if (i > 0) nw = round2(nw + net)
      out.push({ m: monthShort(mk) + (mk.endsWith('-01') ? ` ${mk.slice(2, 4)}` : ''), patrimoine: nw, revenus: inc })
    }
    return out
  }, [data, cur])

  // Calendrier des dépenses
  const cal = useMemo(() => {
    const d0 = parseDate(calMonth + '-01')
    const dim = daysInMonth(d0.getFullYear(), d0.getMonth())
    const offset = (d0.getDay() + 6) % 7
    const days = eachDay(calMonth + '-01', `${calMonth}-${String(dim).padStart(2, '0')}`)
    const m = new Map<string, number>()
    for (const x of txInRange(data, days[0], days[days.length - 1])) if (x.kind === 'expense') m.set(x.date, (m.get(x.date) ?? 0) + x.amount - reimbursedFor(data, x.id))
    const max = Math.max(1, ...m.values())
    return { offset, days: days.map((d) => ({ d, v: round2(m.get(d) ?? 0), i: (m.get(d) ?? 0) / max })) }
  }, [data, calMonth])

  return (
    <Page title="Statistiques" back>
      <SpaceLinks space="coach" />
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {PERIODS.map((x) => <Pill key={x.v} active={p === x.v} onClick={() => setP(x.v)}>{x.l}</Pill>)}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <MiniStat label="Revenus" value={totalInc} tone="good" />
        <MiniStat label="Dépenses" value={totalExp} />
        <MiniStat label="Moy. / jour" value={totalExp / nDays} />
      </div>

      {!hasData && txs.length === 0 ? (
        <Empty icon="ChartPie" title="Pas encore de statistiques" text="Elles apparaîtront dès tes premières opérations. Tu peux aussi importer un relevé CSV pour démarrer avec ton historique." />
      ) : (
        <>
          {/* Répartition */}
          <SectionTitle>Répartition des dépenses</SectionTitle>
          <Card>
            {byCat.length === 0 ? <p className="text-[14px] text-muted">Aucune dépense sur la période.</p> : (
              <>
                <div className="relative mx-auto h-56 w-56">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={byCat} dataKey="value" innerRadius="66%" outerRadius="100%" paddingAngle={2} cornerRadius={6} stroke="none" animationDuration={800}
                        onClick={(_, i) => setActiveSlice(activeSlice === i ? null : i)}>
                        {byCat.map((c, i) => <Cell key={c.id} fill={c.color} opacity={activeSlice === null || activeSlice === i ? 1 : 0.3} style={{ cursor: 'pointer', outline: 'none' }} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <div>
                      <p className="text-[12px] text-muted">{activeSlice !== null ? byCat[activeSlice].name : 'Total'}</p>
                      <Money value={activeSlice !== null ? byCat[activeSlice].value : totalExp} className="text-[22px] font-bold" />
                      {activeSlice !== null && <p className="text-[12px] text-muted">{pct(byCat[activeSlice].value / totalExp)}</p>}
                    </div>
                  </div>
                </div>
                <div className="mt-3 space-y-1">
                  {byCat.map((c, i) => (
                    <button key={c.id} onClick={() => setCatDetail(c.id)} onMouseEnter={() => setActiveSlice(i)} className="press flex w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left">
                      <CatIcon icon={c.icon} color={c.color} size={32} />
                      <span className="flex-1 text-[14px] font-medium">{c.name}</span>
                      <span className="text-[12px] text-muted">{pct(c.value / totalExp)}</span>
                      <Money value={c.value} className="w-20 text-right text-[14px] font-semibold" />
                      <Icon name="ChevronRight" size={15} className="text-faint" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* Revenus vs dépenses */}
          <SectionTitle>Revenus et dépenses (12 mois)</SectionTitle>
          <Card>
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={series} margin={{ left: -10, right: 4, top: 8 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="mk" {...axisProps} tickFormatter={monthShort} />
                  <YAxis {...axisProps} tickFormatter={hidden ? () => '•' : compactEur} width={44} />
                  <Tooltip content={<ChartTooltip names={{ income: 'Revenus', expenses: 'Dépenses' }} labelFormat={(m: string) => capitalize(monthName(m))} />} />
                  <Bar dataKey="income" fill="var(--good)" radius={[6, 6, 0, 0]} maxBarSize={14} />
                  <Bar dataKey="expenses" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Legendish items={[['var(--good)', 'Revenus'], ['var(--accent)', 'Dépenses']]} />
          </Card>

          {/* Épargne et patrimoine */}
          <SectionTitle>Évolution de l’épargne et du patrimoine</SectionTitle>
          <Card>
            <div className="h-52">
              <ResponsiveContainer>
                <ComposedChart data={series} margin={{ left: -10, right: 4, top: 8 }}>
                  <defs><linearGradient id="nwf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="mk" {...axisProps} tickFormatter={monthShort} />
                  <YAxis {...axisProps} tickFormatter={hidden ? () => '•' : compactEur} width={44} />
                  <Tooltip content={<ChartTooltip names={{ netWorth: 'Patrimoine net', savings: 'Épargne', saved: 'Versé ce mois' }} labelFormat={(m: string) => capitalize(monthName(m))} />} />
                  <Area dataKey="netWorth" type="monotone" stroke="var(--accent)" strokeWidth={2.2} fill="url(#nwf)" />
                  <Line dataKey="savings" type="monotone" stroke="var(--good)" strokeWidth={2.2} dot={false} />
                  <Bar dataKey="saved" fill="var(--accent-3)" radius={[4, 4, 0, 0]} maxBarSize={10} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <Legendish items={[['var(--accent)', 'Patrimoine net'], ['var(--good)', 'Épargne'], ['var(--accent-3)', 'Versements']]} />
          </Card>

          {/* Calendrier */}
          <SectionTitle>Calendrier des dépenses</SectionTitle>
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <button aria-label="Mois précédent" onClick={() => setCalMonth(shiftMonth(calMonth, -1))} className="press grid h-8 w-8 place-items-center rounded-full bg-surface-2"><Icon name="ChevronLeft" size={16} /></button>
              <span className="text-[14px] font-semibold">{capitalize(monthName(calMonth))}</span>
              <button aria-label="Mois suivant" disabled={calMonth >= cur} onClick={() => setCalMonth(shiftMonth(calMonth, 1))} className="press grid h-8 w-8 place-items-center rounded-full bg-surface-2 disabled:opacity-30"><Icon name="ChevronRight" size={16} /></button>
            </div>
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10.5px] text-faint">
              {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <span key={i}>{d}</span>)}
              {Array.from({ length: cal.offset }).map((_, i) => <span key={'o' + i} />)}
              {cal.days.map(({ d, v, i }) => (
                <motion.button key={d} whileTap={{ scale: 0.9 }} onClick={() => v > 0 && setDayDetail(d)}
                  className={cx('flex aspect-square flex-col items-center justify-center rounded-xl text-[12px] font-semibold', d === t && 'ring-2 ring-accent', d > t && 'opacity-35')}
                  style={{ background: v > 0 ? `color-mix(in srgb, var(--accent) ${Math.round(15 + i * 70)}%, transparent)` : 'var(--surface-2)', color: i > 0.55 ? '#fff' : undefined }}>
                  {Number(d.slice(8))}
                  {v > 0 && !hidden && <span className="text-[8.5px] font-medium opacity-85">{Math.round(v)}€</span>}
                </motion.button>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-faint">Plus la case est foncée, plus la dépense du jour est élevée. Les cases grises sont des journées sans dépense.</p>
          </Card>

          {/* Top dépenses */}
          <SectionTitle>Plus grosses dépenses</SectionTitle>
          <Card className="!py-1.5">
            {top.length === 0 && <p className="py-3 text-[14px] text-muted">Aucune dépense.</p>}
            {top.map((x, i) => {
              const c = data.categories.find((c) => c.id === x.categoryId)
              return (
                <div key={x.id} className={cx('flex items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
                  <span className="w-5 text-center text-[13px] font-bold text-faint">{i + 1}</span>
                  <CatIcon icon={c?.icon} color={c?.color} size={34} />
                  <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-medium">{x.description || c?.name}</p><p className="text-[12px] text-muted">{fmtDate(x.date)}</p></div>
                  <Money value={-x.amount} className="text-[14px] font-semibold" />
                </div>
              )
            })}
          </Card>

          {/* Comparaison annuelle */}
          <SectionTitle>Comparaison annuelle des dépenses</SectionTitle>
          <Card>
            <div className="h-52">
              <ResponsiveContainer>
                <BarChart data={yearCmp} margin={{ left: -10, right: 4, top: 8 }}>
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="m" {...axisProps} />
                  <YAxis {...axisProps} tickFormatter={hidden ? () => '•' : compactEur} width={44} />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar dataKey={py} fill="var(--faint)" radius={[5, 5, 0, 0]} maxBarSize={10} />
                  <Bar dataKey={y} fill="var(--accent)" radius={[5, 5, 0, 0]} maxBarSize={10} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Legendish items={[['var(--faint)', py], ['var(--accent)', y]]} />
          </Card>
        </>
      )}

      {/* Comparateur */}
      <SectionTitle>Toi aujourd’hui vs il y a 3 mois</SectionTitle>
      <Card>
        {!cmp.hasThen ? (
          <p className="text-[14px] text-muted">Le comparateur s’activera quand tu auras 3 mois d’historique (ou importe un relevé CSV plus ancien).</p>
        ) : (
          <>
            <p className="mb-3 text-[12px] text-muted">30 derniers jours, comparés aux 30 mêmes jours il y a 3 mois.</p>
            <div className="grid grid-cols-3 gap-2">
              <CmpTile label="Dépenses" now={cmp.expenses.now} then={cmp.expenses.then} lowerIsBetter />
              <CmpTile label="Épargne" now={cmp.saved.now} then={cmp.saved.then} />
              <CmpTile label="Jours sans dépense" now={cmp.noSpend.now} then={cmp.noSpend.then} plain />
            </div>
            <div className="mt-4 space-y-3">
              {cmp.rows.map((r) => {
                const max = Math.max(1, ...cmp.rows.map((x) => Math.max(x.now, x.then)))
                const better = r.now <= r.then
                return (
                  <div key={r.id}>
                    <div className="mb-1 flex items-center gap-2 text-[13.5px]"><CatIcon icon={r.icon} color={r.color} size={26} /><span className="flex-1 font-medium">{r.name}</span>
                      <span className={cx('text-[12.5px] font-semibold', better ? 'text-good' : 'text-bad')}>{r.then > 0 ? `${better ? '−' : '+'}${Math.abs(Math.round(((r.now - r.then) / r.then) * 100))} %` : 'nouveau'}</span></div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2"><span className="w-14 text-[10.5px] text-faint">Il y a 3 m.</span><div className="h-1.5 flex-1 rounded-full bg-surface-2"><div className="h-1.5 rounded-full bg-faint" style={{ width: `${(r.then / max) * 100}%` }} /></div><Money value={r.then} decimals={false} className="w-12 text-right text-[11.5px] text-muted" /></div>
                      <div className="flex items-center gap-2"><span className="w-14 text-[10.5px] text-faint">Maintenant</span><div className="h-1.5 flex-1 rounded-full bg-surface-2"><div className="h-1.5 rounded-full" style={{ width: `${(r.now / max) * 100}%`, background: r.color }} /></div><Money value={r.now} decimals={false} className="w-12 text-right text-[11.5px] font-semibold" /></div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>

      {/* Prévisions */}
      <SectionTitle>Prévision du patrimoine (12 mois)</SectionTitle>
      <Card>
        <div className="h-48">
          <ResponsiveContainer>
            <AreaChart data={forecast} margin={{ left: -10, right: 4, top: 8 }}>
              <defs><linearGradient id="fcf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent-3)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--accent-3)" stopOpacity={0} /></linearGradient></defs>
              <XAxis dataKey="m" {...axisProps} interval={1} />
              <YAxis {...axisProps} tickFormatter={hidden ? () => '•' : compactEur} width={44} />
              <Tooltip content={<ChartTooltip names={{ patrimoine: 'Patrimoine prévu', revenus: 'Revenus' }} />} />
              <Area dataKey="patrimoine" type="monotone" stroke="var(--accent-3)" strokeWidth={2.2} strokeDasharray="6 4" fill="url(#fcf)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-muted">Projection basée sur tes revenus récurrents (en tenant compte de leur date de fin), tes charges fixes, tes budgets et ton estimation d’autres dépenses.</p>
      </Card>

      <CategorySheet id={catDetail} from={from} to={to} onClose={() => setCatDetail(null)} />
      <DaySheet date={dayDetail} onClose={() => setDayDetail(null)} />
    </Page>
  )
}

function CmpTile({ label, now, then, lowerIsBetter, plain }: { label: string; now: number; then: number; lowerIsBetter?: boolean; plain?: boolean }) {
  const diff = now - then
  const good = lowerIsBetter ? diff <= 0 : diff >= 0
  return (
    <div className="rounded-2xl bg-surface-2 p-2.5 text-center">
      <p className="text-[10.5px] leading-tight text-muted">{label}</p>
      <p className="num mt-0.5 text-[15px] font-bold">{plain ? now : <Money value={now} decimals={false} />}</p>
      <p className={cx('text-[11px] font-semibold', good ? 'text-good' : 'text-bad')}>{diff === 0 ? '=' : diff > 0 ? '+' : '−'}{plain ? Math.abs(diff) : <Money value={Math.abs(diff)} decimals={false} />}</p>
    </div>
  )
}

function MiniStat({ label, value, tone }: { label: string; value: number; tone?: 'good' }) {
  return <Card className="!p-3"><p className="text-[11.5px] text-muted">{label}</p><Money value={value} decimals={false} className={cx('text-[17px] font-bold', tone === 'good' && 'text-good')} /></Card>
}

function Legendish({ items }: { items: Array<[string, string]> }) {
  return <div className="mt-2 flex flex-wrap justify-center gap-4 text-[12px] text-muted">{items.map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>)}</div>
}

function CategorySheet({ id, from, to, onClose }: { id: string | null; from: string; to: string; onClose: () => void }) {
  const data = useData()
  const c = data.categories.find((x) => x.id === id)
  const txs = id ? txInRange(data, from, to).filter((x) => x.kind === 'expense' && (x.categoryId ?? 'none') === id).sort((a, b) => b.date.localeCompare(a.date)) : []
  const subs = new Map<string, number>()
  for (const x of txs) subs.set(x.subcategory ?? 'Autre', round2((subs.get(x.subcategory ?? 'Autre') ?? 0) + x.amount))
  const monthsTrend = id ? Array.from({ length: 6 }, (_, i) => { const m = shiftMonth(monthKey(today()), i - 5); return { m: monthShort(m), v: sum(txInRange(data, m + '-01', monthEnd(m + '-01')).filter((x) => x.categoryId === id).map(spendValue)) } }) : []
  return (
    <Sheet open={Boolean(id)} onClose={onClose} title={c?.name ?? 'Catégorie'}>
      <div className="space-y-4 py-2">
        <div className="h-36">
          <ResponsiveContainer>
            <BarChart data={monthsTrend} margin={{ left: -16, right: 4 }}>
              <XAxis dataKey="m" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={compactEur} width={40} />
              <Tooltip content={<ChartTooltip names={{ v: 'Dépensé' }} />} />
              <Bar dataKey="v" fill={c?.color ?? 'var(--accent)'} radius={[6, 6, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {subs.size > 1 && <div className="flex flex-wrap gap-2">{[...subs.entries()].map(([s, v]) => <span key={s} className="rounded-full bg-surface-2 px-3 py-1 text-[12.5px]">{s} · <Money value={v} /></span>)}</div>}
        <div>{txs.map((x) => <div key={x.id} className="flex justify-between border-b border-line py-2 text-[14px]"><span className="truncate pr-2">{x.description || x.subcategory || c?.name}<span className="ml-2 text-[12px] text-muted">{fmtDate(x.date, 'day')}</span></span><Money value={-x.amount} /></div>)}</div>
      </div>
    </Sheet>
  )
}

function DaySheet({ date, onClose }: { date: string | null; onClose: () => void }) {
  const data = useData()
  const txs = date ? txInRange(data, date, date).filter((x) => x.kind === 'expense') : []
  return (
    <Sheet open={Boolean(date)} onClose={onClose} title={date ? capitalize(fmtDate(date, 'long')) : ''}>
      <div className="py-2">{txs.map((x) => { const c = data.categories.find((k) => k.id === x.categoryId); return <div key={x.id} className="flex items-center gap-3 border-b border-line py-2.5"><CatIcon icon={c?.icon} color={c?.color} size={32} /><span className="flex-1 text-[14px]">{x.description || c?.name}</span><Money value={-x.amount} className="font-semibold" /></div> })}</div>
    </Sheet>
  )
}

export { addMonths, Legend, fmt }
