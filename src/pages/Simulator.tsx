import { SpaceLinks } from '../components/SpaceLinks'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useData } from '../lib/store'
import { activeRecurrings, balancesSummary, essentialMonthlySpend, monthOverview, monthlyPlan } from '../lib/finance'
import { addMonths, fmt, monthName, monthShort, round2, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Card, Money, Page, Pill, Range, cx } from '../components/ui'
import { Area, AreaChart, Bar, BarChart, ChartTooltip, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, axisProps, compactEur } from '../components/charts'

type Tab = 'achat' | 'baisse' | 'epargne' | 'voiture' | 'credit' | 'salaire' | 'autonomie'
const TABS: Array<{ v: Tab; l: string; icon: string; q: string }> = [
  { v: 'achat', l: 'Achat', icon: 'ShoppingBag', q: 'Puis-je me permettre cet achat ?' },
  { v: 'baisse', l: 'Baisse de revenus', icon: 'TrendingDown', q: 'Que se passe-t-il si mes revenus diminuent ?' },
  { v: 'epargne', l: 'Épargne sur 1 an', icon: 'PiggyBank', q: 'Combien puis-je économiser ?' },
  { v: 'voiture', l: 'Voiture', icon: 'Car', q: 'Combien de temps pour acheter une voiture ?' },
  { v: 'credit', l: 'Nouveau crédit', icon: 'Landmark', q: 'Quel serait l’impact d’un nouveau crédit ?' },
  { v: 'salaire', l: 'Nouveau salaire', icon: 'Briefcase', q: 'Quel serait mon budget avec un salaire ?' },
  { v: 'autonomie', l: 'Autonomie', icon: 'Hourglass', q: 'Combien de temps puis-je vivre avec mon épargne ?' },
]

function useBase() {
  const data = useData()
  return useMemo(() => {
    const plan = monthlyPlan(data)
    const bal = balancesSummary(data)
    const ov = monthOverview(data)
    const debt = activeRecurrings(data, 'expense').filter((r) => data.categories.find((c) => c.id === r.categoryId)?.name === 'Crédits').reduce((a, r) => a + r.amount, 0)
    return { ...plan, savings: bal.savings, liquid: Math.max(0, bal.liquid), cash: bal.savings + Math.max(0, bal.liquid), essential: essentialMonthlySpend(data), forecast: ov.forecastAfterSavings, capacity: Math.max(0, plan.left), debt }
  }, [data])
}

export const loanPayment = (P: number, annualRate: number, n: number) => {
  if (n <= 0) return 0
  const r = annualRate / 100 / 12
  return r === 0 ? P / n : (P * r) / (1 - Math.pow(1 + r, -n))
}

export default function Simulator() {
  const [tab, setTab] = useState<Tab>('achat')
  const cur = TABS.find((t) => t.v === tab)!
  return (
    <Page title="Simulateur" back subtitle="Aucune simulation ne modifie tes données réelles">
      <SpaceLinks space="avenir" />
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => <Pill key={t.v} active={tab === t.v} onClick={() => setTab(t.v)}>{t.l}</Pill>)}
      </div>
      <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        <div className="mb-3 mt-4 flex items-center gap-3 px-1">
          <span className="grad-accent grid h-10 w-10 place-items-center rounded-xl text-white"><Icon name={cur.icon} size={20} /></span>
          <p className="text-[17px] font-bold leading-tight">{cur.q}</p>
        </div>
        {tab === 'achat' && <Purchase />}
        {tab === 'baisse' && <IncomeDrop />}
        {tab === 'epargne' && <SavingsYear />}
        {tab === 'voiture' && <CarSim />}
        {tab === 'credit' && <Loan />}
        {tab === 'salaire' && <Salary />}
        {tab === 'autonomie' && <Runway />}
      </motion.div>
    </Page>
  )
}

// ------------------------------------------------------------------ composants communs
function Slider({ label, value, min, max, step, onChange, suffix = '€', format }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; suffix?: string; format?: (v: number) => string }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-[13.5px] text-muted">{label}</span>
        <span className="num text-[17px] font-bold">{format ? format(value) : `${value.toLocaleString('fr-FR')} ${suffix}`}</span>
      </div>
      <Range value={value} min={min} max={max} step={step} onChange={onChange} />
    </div>
  )
}

function Verdict({ tone, title, text }: { tone: 'good' | 'warn' | 'bad'; title: string; text: string }) {
  const c = tone === 'good' ? 'var(--good)' : tone === 'warn' ? 'var(--warn)' : 'var(--bad)'
  return (
    <motion.div initial={{ scale: 0.98, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} key={title} className="rounded-[20px] p-4" style={{ background: `color-mix(in srgb, ${c} 12%, transparent)`, border: `1px solid color-mix(in srgb, ${c} 30%, transparent)` }}>
      <p className="flex items-center gap-2 text-[15.5px] font-bold" style={{ color: c }}><Icon name={tone === 'good' ? 'CircleCheck' : tone === 'warn' ? 'CircleAlert' : 'TriangleAlert'} size={18} />{title}</p>
      <p className="mt-1 text-[13.5px] leading-relaxed">{text}</p>
    </motion.div>
  )
}

function Kv({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'good' | 'bad' }) {
  return <div className="rounded-2xl bg-surface-2 p-3"><p className="text-[11.5px] text-muted">{label}</p><p className={cx('num text-[17px] font-bold', tone === 'good' && 'text-good', tone === 'bad' && 'text-bad')}>{value}</p></div>
}

function CompareChart({ data, a = 'Actuel', b = 'Scénario', yKeyA = 'a', yKeyB = 'b', zero }: { data: any[]; a?: string; b?: string; yKeyA?: string; yKeyB?: string; zero?: boolean }) {
  return (
    <div className="h-52">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ left: -6, right: 6, top: 8 }}>
          <XAxis dataKey="m" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axisProps} tickFormatter={compactEur} width={46} />
          <Tooltip content={<ChartTooltip names={{ [yKeyA]: a, [yKeyB]: b }} />} />
          {zero && <ReferenceLine y={0} stroke="var(--bad)" strokeDasharray="4 4" />}
          <Line dataKey={yKeyA} type="monotone" stroke="var(--faint)" strokeWidth={2} strokeDasharray="5 4" dot={false} />
          <Line dataKey={yKeyB} type="monotone" stroke="var(--accent)" strokeWidth={2.6} dot={false} animationDuration={500} />
        </LineChart>
      </ResponsiveContainer>
      <div className="flex justify-center gap-4 text-[12px] text-muted"><span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-faint" />{a}</span><span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-accent" />{b}</span></div>
    </div>
  )
}

const mLabel = (i: number) => { const d = addMonths(today(), i); return monthShort(d.slice(0, 7)) + (d.slice(5, 7) === '01' ? ' ' + d.slice(2, 4) : '') }

// ------------------------------------------------------------------ 1. Achat
function Purchase() {
  const b = useBase()
  const [price, setPrice] = useState(300)
  const [n, setN] = useState(1)
  const monthly = price / n
  const left = round2(b.forecast - monthly)
  const recover = b.capacity > 0 ? Math.ceil(price / b.capacity) : Infinity
  const cushionAfter = b.essential > 0 ? (b.cash - price) / b.essential : 0
  const tone = left >= 0 ? 'good' : price <= b.forecast + b.savings * 0.3 ? 'warn' : 'bad'
  const chart = Array.from({ length: 13 }, (_, i) => ({ m: mLabel(i), a: round2(b.cash + b.capacity * i), b: round2(b.cash + b.capacity * i - Math.min(i + 1, n) * monthly) }))
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Prix de l’achat" value={price} min={10} max={5000} step={10} onChange={setPrice} />
        <Slider label="Paiement" value={n} min={1} max={12} step={1} onChange={setN} format={(v) => (v === 1 ? 'Comptant' : `En ${v} fois`)} />
      </Card>
      <Verdict tone={tone} title={tone === 'good' ? 'Oui, sans toucher à ton épargne' : tone === 'warn' ? 'Possible, mais serré' : 'Mieux vaut attendre'}
        text={tone === 'good' ? `Il te resterait ${fmt(left)} en fin de mois après ton épargne prévue.` : tone === 'warn' ? `Cet achat réduirait ton épargne du mois de ${fmt(-left)}. Il faudrait ${recover} mois de capacité d’épargne pour le compenser.` : `Il manquerait ${fmt(-left)} ce mois-ci. En épargnant ${fmt(b.capacity)} par mois, tu pourrais l’acheter dans ${Number.isFinite(recover) ? recover : '—'} mois.`} />
      <div className="grid grid-cols-3 gap-2">
        <Kv label={n > 1 ? 'Mensualité' : 'Coût'} value={<Money value={monthly} decimals={false} />} />
        <Kv label="Récupéré en" value={Number.isFinite(recover) ? `${recover} mois` : '—'} />
        <Kv label="Coussin après" value={`${Math.max(0, cushionAfter).toFixed(1).replace('.', ',')} mois`} tone={cushionAfter < 3 ? 'bad' : 'good'} />
      </div>
      <Card><p className="mb-2 text-[13px] font-semibold text-muted">Argent disponible + épargne sur 12 mois</p><CompareChart data={chart} a="Sans l’achat" b="Avec l’achat" /></Card>
    </div>
  )
}

// ------------------------------------------------------------------ 2. Baisse de revenus
function IncomeDrop() {
  const b = useBase()
  const [income, setIncome] = useState(0)
  const [when, setWhen] = useState(3)
  const spend = b.fixed + b.budgets + b.other
  const chart = useMemo(() => {
    let a = b.cash, s = b.cash
    return Array.from({ length: 25 }, (_, i) => {
      if (i > 0) { a += b.income - spend; s += (i >= when ? income : b.income) - spend }
      return { m: mLabel(i), a: round2(a), b: round2(s) }
    })
  }, [b, income, when])
  const zero = chart.findIndex((p) => p.b < 0)
  const monthlyDelta = income - spend
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Nouveaux revenus mensuels" value={income} min={0} max={2500} step={10} onChange={setIncome} />
        <Slider label="À partir de" value={when} min={0} max={12} step={1} onChange={setWhen} format={(v) => (v === 0 ? 'Maintenant' : `Dans ${v} mois`)} />
      </Card>
      <Verdict tone={monthlyDelta >= 0 ? 'good' : zero === -1 ? 'warn' : 'bad'}
        title={monthlyDelta >= 0 ? 'Tu restes à l’équilibre' : zero === -1 ? 'Ton épargne diminue' : `Épargne épuisée vers ${monthName(addMonths(today(), zero).slice(0, 7))}`}
        text={monthlyDelta >= 0 ? `Avec ${fmt(income)} par mois, tu couvres tes dépenses (${fmt(spend)}) et épargnes encore ${fmt(monthlyDelta)}.` : `Tu perdrais ${fmt(-monthlyDelta)} par mois. Pour tenir, réduis tes budgets ou constitue dès maintenant une réserve de ${fmt(-monthlyDelta * 6)} (6 mois).`} />
      <div className="grid grid-cols-2 gap-2">
        <Kv label="Dépenses mensuelles prévues" value={<Money value={spend} decimals={false} />} />
        <Kv label="Solde mensuel" value={<Money value={monthlyDelta} sign decimals={false} />} tone={monthlyDelta < 0 ? 'bad' : 'good'} />
      </div>
      <Card><p className="mb-2 text-[13px] font-semibold text-muted">Ton argent sur 24 mois</p><CompareChart data={chart} a="Revenus actuels" b="Scénario" zero /></Card>
    </div>
  )
}

// ------------------------------------------------------------------ 3. Épargne annuelle
function SavingsYear() {
  const b = useBase()
  const [m, setM] = useState(Math.round(Math.max(50, b.capacity) / 10) * 10)
  const [rate, setRate] = useState(1.7)
  const [years, setYears] = useState(1)
  const chart = useMemo(() => {
    let v = b.savings, deposits = b.savings
    const out = []
    for (let i = 0; i <= years * 12; i++) {
      if (i > 0) { v = v * (1 + rate / 100 / 12) + m; deposits += m }
      if (years <= 2 || i % 3 === 0) out.push({ m: mLabel(i), capital: round2(deposits), total: round2(v) })
    }
    return out
  }, [b.savings, m, rate, years])
  const last = chart[chart.length - 1]
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Épargne mensuelle" value={m} min={10} max={1000} step={10} onChange={setM} />
        <Slider label="Taux annuel (Livret A : 1,7 %)" value={rate} min={0} max={5} step={0.1} onChange={setRate} format={(v) => `${v.toFixed(1).replace('.', ',')} %`} />
        <Slider label="Durée" value={years} min={1} max={10} step={1} onChange={setYears} format={(v) => `${v} an${v > 1 ? 's' : ''}`} />
      </Card>
      <div className="grid grid-cols-3 gap-2">
        <Kv label="Épargné" value={<Money value={m * 12 * years} decimals={false} />} />
        <Kv label="Intérêts" value={<Money value={last.total - last.capital} decimals={false} />} tone="good" />
        <Kv label="Total final" value={<Money value={last.total} decimals={false} />} />
      </div>
      <Card>
        <div className="h-52">
          <ResponsiveContainer>
            <AreaChart data={chart} margin={{ left: -6, right: 6, top: 8 }}>
              <defs><linearGradient id="sy" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--good)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--good)" stopOpacity={0} /></linearGradient></defs>
              <XAxis dataKey="m" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
              <YAxis {...axisProps} tickFormatter={compactEur} width={46} />
              <Tooltip content={<ChartTooltip names={{ total: 'Total avec intérêts', capital: 'Versements' }} />} />
              <Area dataKey="total" type="monotone" stroke="var(--good)" strokeWidth={2.4} fill="url(#sy)" />
              <Area dataKey="capital" type="monotone" stroke="var(--faint)" strokeDasharray="4 4" fill="transparent" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <p className="px-2 text-[12px] text-faint">Le taux du Livret A est fixé par l’État et peut évoluer ; vérifie le taux en vigueur. Intérêts calculés mensuellement à titre indicatif.</p>
    </div>
  )
}

// ------------------------------------------------------------------ 4. Voiture
function CarSim() {
  const b = useBase()
  const [price, setPrice] = useState(8000)
  const [apport, setApport] = useState(Math.min(1000, Math.round(b.savings / 100) * 100))
  const [m, setM] = useState(Math.max(50, Math.round(b.capacity / 2 / 10) * 10))
  const [loanMonths, setLoanMonths] = useState(48)
  const remaining = Math.max(0, price - apport)
  const months = m > 0 ? Math.ceil(remaining / m) : Infinity
  const pay = loanPayment(remaining, 6.5, loanMonths)
  const cost = pay * loanMonths - remaining
  const yearly = 1200 // assurance + entretien indicatifs
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Prix de la voiture" value={price} min={1000} max={30000} step={250} onChange={setPrice} />
        <Slider label="Apport (depuis l’épargne)" value={apport} min={0} max={Math.max(0, Math.round(b.savings / 100) * 100, 500)} step={100} onChange={setApport} />
        <Slider label="Épargne mensuelle dédiée" value={m} min={20} max={800} step={10} onChange={setM} />
      </Card>
      <Verdict tone={months <= 12 ? 'good' : months <= 30 ? 'warn' : 'bad'} title={Number.isFinite(months) ? `Achat comptant possible dans ${months} mois` : 'Augmente ton épargne mensuelle'}
        text={Number.isFinite(months) ? `Soit vers ${monthName(addMonths(today(), months).slice(0, 7))}, en mettant ${fmt(m)} de côté chaque mois.` : ''} />
      <Card>
        <p className="text-[14px] font-semibold">Comparaison avec un crédit auto</p>
        <div className="mt-3"><Slider label="Durée du crédit" value={loanMonths} min={12} max={72} step={6} onChange={setLoanMonths} format={(v) => `${v} mois`} /></div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Kv label="Mensualité (6,5 %)" value={<Money value={pay} decimals={false} />} />
          <Kv label="Coût du crédit" value={<Money value={cost} decimals={false} />} tone="bad" />
          <Kv label="Endettement" value={`${Math.round(((pay + b.debt) / Math.max(1, b.income)) * 100)} %`} tone={(pay + b.debt) / Math.max(1, b.income) > 0.33 ? 'bad' : undefined} />
        </div>
        <p className="mt-3 text-[12.5px] leading-relaxed text-muted">Épargner {months} mois t’évite {fmt(cost, { decimals: false })} d’intérêts. Prévois aussi environ {fmt(yearly / 12, { decimals: false })} par mois d’assurance et d’entretien (estimation indicative). Le taux de 6,5 % est une hypothèse : compare les offres réelles.</p>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ 5. Crédit
function Loan() {
  const b = useBase()
  const [amount, setAmount] = useState(3000)
  const [rate, setRate] = useState(5.5)
  const [months, setMonths] = useState(24)
  const pay = loanPayment(amount, rate, months)
  const total = pay * months
  const ratio = (pay + b.debt) / Math.max(1, b.income)
  const after = b.capacity - pay
  const amort = useMemo(() => {
    let c = amount
    const r = rate / 100 / 12
    const out = []
    for (let i = 1; i <= months; i++) {
      const int = c * r
      const prin = pay - int
      c = Math.max(0, c - prin)
      if (months <= 24 || i % Math.ceil(months / 24) === 0) out.push({ m: String(i), capital: round2(prin), interets: round2(int) })
    }
    return out
  }, [amount, rate, months, pay])
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Montant emprunté" value={amount} min={500} max={30000} step={250} onChange={setAmount} />
        <Slider label="Taux annuel (TAEG)" value={rate} min={0} max={20} step={0.1} onChange={setRate} format={(v) => `${v.toFixed(1).replace('.', ',')} %`} />
        <Slider label="Durée" value={months} min={6} max={84} step={6} onChange={setMonths} format={(v) => `${v} mois`} />
      </Card>
      <Verdict tone={ratio <= 0.2 && after >= 0 ? 'good' : ratio <= 0.33 && after >= 0 ? 'warn' : 'bad'}
        title={ratio > 0.33 ? 'Endettement trop élevé' : after < 0 ? 'Ton budget ne le supporte pas' : ratio > 0.2 ? 'Supportable, mais engageant' : 'Impact maîtrisé'}
        text={`Mensualité de ${fmt(pay)} : ton taux d’endettement passerait à ${Math.round(ratio * 100)} % (crédit actuel inclus) et ta capacité d’épargne à ${fmt(after)} par mois.${b.income && b.capacity < 0 ? '' : ''}`} />
      <div className="grid grid-cols-3 gap-2">
        <Kv label="Mensualité" value={<Money value={pay} />} />
        <Kv label="Coût total" value={<Money value={total - amount} decimals={false} />} tone="bad" />
        <Kv label="Total remboursé" value={<Money value={total} decimals={false} />} />
      </div>
      <Card>
        <p className="mb-2 text-[13px] font-semibold text-muted">Répartition de chaque mensualité</p>
        <div className="h-44">
          <ResponsiveContainer>
            <BarChart data={amort} margin={{ left: -14, right: 4 }}>
              <XAxis dataKey="m" {...axisProps} interval="preserveStartEnd" />
              <YAxis {...axisProps} width={40} tickFormatter={(v) => `${Math.round(v)}€`} />
              <Tooltip content={<ChartTooltip names={{ capital: 'Capital', interets: 'Intérêts' }} labelFormat={(m: string) => `Mois ${m}`} />} />
              <Bar dataKey="capital" stackId="a" fill="var(--accent)" />
              <Bar dataKey="interets" stackId="a" fill="var(--bad)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------ 6. Nouveau salaire
function Salary() {
  const b = useBase()
  const [salary, setSalary] = useState(1500)
  const [rent, setRent] = useState(0)
  const living = b.budgets + b.other
  const fixed = b.fixed + rent
  const free = salary - fixed - living
  const save = Math.max(0, Math.round(free * (rent ? 0.5 : 0.65)))
  const fun = Math.max(0, free - save)
  const rows = [
    { l: 'Charges fixes', cur: b.fixed, nw: fixed, c: '#94a3b8' },
    { l: 'Vie courante', cur: living, nw: living, c: '#60a5fa' },
    { l: 'Épargne conseillée', cur: b.capacity, nw: save, c: '#34d399' },
    { l: 'Marge plaisir', cur: 0, nw: fun, c: '#f472b6' },
  ]
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Salaire net mensuel" value={salary} min={800} max={4000} step={50} onChange={setSalary} />
        <Slider label="Loyer éventuel" value={rent} min={0} max={1200} step={25} onChange={setRent} />
      </Card>
      <Verdict tone={free > 0 ? 'good' : 'bad'} title={`${free >= 0 ? '+' : ''}${fmt(salary - b.income, { decimals: false })} par rapport à aujourd’hui`}
        text={free > 0 ? `Tu pourrais épargner ${fmt(save)} par mois (${Math.round((save / salary) * 100)} % du salaire) tout en gardant ${fmt(fun)} de marge.` : 'Ce salaire ne couvrirait pas tes dépenses actuelles avec ce loyer.'} />
      <Card className="space-y-3">
        <div className="flex h-4 overflow-hidden rounded-full">
          {rows.map((r) => <motion.div key={r.l} animate={{ width: `${(Math.max(0, r.nw) / Math.max(1, salary)) * 100}%` }} style={{ background: r.c }} />)}
        </div>
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-2 text-[13.5px]">
          <span className="text-[12px] text-muted">Poste</span><span className="text-right text-[12px] text-muted">Aujourd’hui</span><span className="text-right text-[12px] text-muted">Avec ce salaire</span>
          {rows.map((r) => (
            <div key={r.l} className="contents">
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: r.c }} />{r.l}</span>
              <Money value={r.cur} decimals={false} className="text-right text-muted" />
              <Money value={r.nw} decimals={false} className="text-right font-semibold" />
            </div>
          ))}
        </div>
      </Card>
      <p className="px-2 text-[12px] text-faint">Si tu touches une allocation chômage, un salaire peut la réduire ou la suspendre selon les règles de cumul : vérifie avec France Travail.</p>
    </div>
  )
}

// ------------------------------------------------------------------ 7. Autonomie
function Runway() {
  const b = useBase()
  const [cash, setCash] = useState(Math.round(b.cash / 50) * 50)
  const [spend, setSpend] = useState(Math.max(100, Math.round(b.essential / 10) * 10))
  const [extra, setExtra] = useState(0)
  const burn = Math.max(0, spend - extra)
  const months = burn > 0 ? cash / burn : Infinity
  const chart = Array.from({ length: Math.min(36, Number.isFinite(months) ? Math.ceil(months) + 3 : 24) + 1 }, (_, i) => ({ m: mLabel(i), b: round2(Math.max(cash - burn * i, 0)), a: round2(Math.max(cash - spend * i, 0)) }))
  return (
    <div className="space-y-3">
      <Card className="space-y-5">
        <Slider label="Épargne et argent disponible" value={cash} min={0} max={Math.max(5000, Math.ceil(b.cash / 1000) * 1000 * 2)} step={50} onChange={setCash} />
        <Slider label="Dépenses mensuelles" value={spend} min={50} max={2000} step={10} onChange={setSpend} />
        <Slider label="Petits revenus éventuels (extras, activité…)" value={extra} min={0} max={1500} step={10} onChange={setExtra} />
      </Card>
      <motion.div className="grad-hero rounded-[24px] p-5 text-center text-white" key={Math.round(months * 10)} initial={{ scale: 0.97 }} animate={{ scale: 1 }}>
        <p className="text-[13px] text-white/80">Tu peux tenir</p>
        <p className="num text-[44px] font-bold leading-tight">{Number.isFinite(months) ? `${months.toFixed(1).replace('.', ',')} mois` : '∞'}</p>
        <p className="text-[13px] text-white/80">{Number.isFinite(months) ? `soit jusqu’en ${monthName(addMonths(today(), Math.floor(months)).slice(0, 7))}` : 'Tes revenus couvrent tes dépenses'}</p>
      </motion.div>
      <Card><CompareChart data={chart} a="Sans revenu" b="Avec revenus d’appoint" /></Card>
      <div className="flex flex-wrap gap-2 px-1">{[3, 6, 12].map((x) => <Badge key={x} tone={months >= x ? 'good' : 'neutral'}>{months >= x ? '✓' : '○'} {x} mois</Badge>)}</div>
    </div>
  )
}
