import { AnimatePresence, motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { alive, balanceSeries, balancesSummary, forecastSeries, healthScore, isLiquid, monthOverview, pendingOccurrences, subscriptions } from '../lib/finance'
import { generateInsights } from '../lib/coach'
import { addDays, capitalize, fmt, fmtDate, monthName, pct, relDay, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { TodayCard } from '../components/Copilot'
import { exitDemo, isDemo } from '../lib/demo'
import { Amount, Badge, Button, Card, CatIcon, IconButton, Money, Pill, Progress, Ring, SectionTitle, Sheet, cx, haptic, stateColor, stateLabel } from '../components/ui'
import { Area, AreaChart, ChartTooltip, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from '../components/charts'
import { TxIcon, useOpenEdit, useTxLabel } from '../components/AddTransaction'
import { InsightCard } from './Coach'
import { MonthGauge } from '../components/MonthGauge'
import { TightModeCard } from '../components/TightMode'
import { GettingStarted } from '../components/GettingStarted'
import { iouSummary } from '../lib/extras'

const RANGES = [
  { k: '30', label: '30 j' },
  { k: '90', label: '3 mois' },
  { k: '365', label: '1 an' },
  { k: 'fc', label: 'Prévision' },
] as const

export default function Dashboard() {
  const data = useData()
  const nav = useNavigate()
  const { updateSettings, postOccurrence, skipOccurrence, toast } = useStore.getState()
  const [range, setRange] = useState<(typeof RANGES)[number]['k']>('30')
  const [scoreOpen, setScoreOpen] = useState(false)
  const t = today()

  const ov = useMemo(() => monthOverview(data, t), [data, t])
  const bal = useMemo(() => balancesSummary(data, t), [data, t])
  const score = useMemo(() => healthScore(data, t), [data, t])
  const insights = useMemo(() => generateInsights(data, t), [data, t])
  const series = useMemo(() => {
    if (range === 'fc') return forecastSeries(data, t)
    const liquid = alive(data.accounts).filter(isLiquid)
    const days = Number(range)
    const s = balanceSeries(data, liquid, addDays(t, -days + 1), t)
    return days > 120 ? s.filter((_, i) => i % 3 === 0 || i === s.length - 1) : s
  }, [data, range, t])
  const upcoming = useMemo(() => pendingOccurrences(data, t, addDays(t, 30), t).slice(0, 5), [data, t])
  const awaitingIncome = ov.pending.filter((p) => p.recurring.kind === 'income' && p.date <= t)
  const recent = useMemo(() => alive(data.transactions).filter((x) => x.date <= t).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, 5), [data.transactions, t])
  const label = useTxLabel()
  const openEdit = useOpenEdit()
  const unread = data.notifications.filter((n) => !n.read && !n.deleted).length
  const hour = new Date().getHours()
  const hello = hour < 6 ? 'Bonne nuit' : hour < 18 ? 'Bonjour' : 'Bonsoir'
  const name = data.settings.firstName
  const forgotten = subscriptions(data, t).filter((s) => s.forgotten).length
  const ious = useMemo(() => iouSummary(data, t), [data, t])
  // Mode essentiel : l'accueil ne garde que l'indispensable (solde, disponible du jour, échéances, dernières opérations)
  const essential = Boolean(data.settings.essential)

  return (
    <div className="safe-top pb-nav mx-auto max-w-xl px-4">
      <MonthGauge />
      {/* En-tête */}
      <header className="flex items-center justify-between pb-4 pt-1">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted">{capitalize(fmtDate(t, 'long'))}</p>
          <h1 className="truncate text-[26px] font-bold tracking-tight">{hello}{name ? `, ${name}` : ''}</h1>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <IconButton name={data.settings.hideAmounts ? 'EyeOff' : 'Eye'} label="Mode discret" onClick={() => updateSettings({ hideAmounts: !data.settings.hideAmounts })} />
          <IconButton name="Bell" label="Notifications" badge={unread} onClick={() => nav('/notifications')} />
          <IconButton name="LayoutGrid" label="Tout Pécule" onClick={() => nav('/plus')} />
          <IconButton name="Settings" label="Réglages" onClick={() => nav('/reglages')} />
        </div>
      </header>

      {/* Carte principale */}
      <motion.div initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="grad-hero relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_24px_60px_-28px_var(--accent)]">
        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[13px] font-medium text-white/75">Solde disponible</p>
            <Amount value={bal.liquid} className="mt-0.5 block text-[40px] font-bold leading-none tracking-tight" />
          </div>
          <button onClick={() => nav('/comptes')} className="press flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-[12px] font-semibold backdrop-blur">
            <Icon name="WalletCards" size={14} /> Comptes
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-white/85">
          <span className="flex items-center gap-1"><Icon name="CalendarClock" size={14} /> Fin du mois : <b className="num"><Money value={ov.forecastEnd} /></b></span>
          {ov.hasPrev && ov.prevExpensesToDate > 0 && (
            <span className="flex items-center gap-1"><Icon name={ov.expensesDelta <= 0 ? 'TrendingDown' : 'TrendingUp'} size={14} /> Dépenses {ov.expensesDelta <= 0 ? '' : '+'}{pct(ov.expensesDelta)} vs mois dernier</span>
          )}
        </div>
        <div className="-mx-2 mt-3 h-[120px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 6, right: 8, left: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="heroFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#fff" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#fff" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="date" hide />
              <YAxis hide domain={['dataMin - 20', 'dataMax + 20']} />
              <Tooltip content={<ChartTooltip names={{ value: range === 'fc' ? 'Prévu' : 'Solde' }} />} cursor={{ stroke: 'rgba(255,255,255,.5)', strokeDasharray: '3 3' }} />
              {Math.min(...series.map((s) => s.value)) < 0 && <ReferenceLine y={0} stroke="rgba(255,255,255,.5)" strokeDasharray="4 4" />}
              <Area type="monotone" dataKey="value" stroke="#fff" strokeWidth={2.2} strokeDasharray={range === 'fc' ? '6 4' : undefined} fill="url(#heroFill)" animationDuration={900} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-1 flex gap-1 rounded-full bg-black/15 p-1">
          {RANGES.map((r) => (
            <button key={r.k} onClick={() => { haptic(4); setRange(r.k) }} className={cx('relative flex-1 rounded-full py-1.5 text-[12px] font-semibold transition', range === r.k ? 'text-[var(--ink)]' : 'text-white/80')}>
              {range === r.k && <motion.span layoutId="hero-range" className="absolute inset-0 rounded-full bg-white" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <span className="relative" style={range === r.k ? { color: '#111' } : undefined}>{r.label}</span>
            </button>
          ))}
        </div>
      </motion.div>

      {isDemo() && (
        <Card className="mt-3 flex items-center gap-3 !p-3.5 ring-1 ring-[#f472b6]/50">
          <Icon name="Sparkles" size={18} className="shrink-0 text-[#f472b6]" />
          <p className="min-w-0 flex-1 text-[13px] leading-snug"><b>Mode démonstration</b> : données d’exemple, rien n’est enregistré dans ton compte.</p>
          <button onClick={async () => { if (await exitDemo()) toast('Tes données sont de retour'); else { toast('Copie de tes données introuvable : ouvre Réglages pour quitter la démo', 'error'); nav('/reglages') } }} className="press shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-[12.5px] font-semibold">Quitter</button>
        </Card>
      )}
      <TodayCard />
      <TightModeCard />
      <GettingStarted />

      {/* Revenu à confirmer : distinction réel / prévisionnel */}
      <AnimatePresence>
        {awaitingIncome.map((p) => (
          <motion.div key={p.recurring.id + p.date} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <Card className="mt-3 flex items-center gap-3 !p-3.5">
              <CatIcon icon="HandCoins" color="var(--good)" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{p.recurring.name} reçu ?</p>
                <p className="text-[12.5px] text-muted">Prévu le {fmtDate(p.date, 'day')} · <Money value={p.amount} /></p>
              </div>
              <button onClick={() => { skipOccurrence(p.recurring, p.date); toast('Échéance ignorée', 'info') }} className="press rounded-full bg-surface-2 px-3 py-1.5 text-[12.5px] font-semibold">Ignorer</button>
              <button onClick={() => { postOccurrence(p.recurring, p.date); haptic(15); toast(`${fmt(p.amount)} encaissés`) }} className="press grad-accent rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-white">Reçu</button>
            </Card>
          </motion.div>
        ))}
      </AnimatePresence>

      {!essential && (<>
      {/* Indicateurs clés */}
      <SectionTitle>{capitalize(monthName(ov.mk))}</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Kpi delay={0.02} icon="ArrowDownLeft" color="var(--good)" label="Revenus du mois" value={ov.income} sub={ov.incomeExpected > 0 ? <><Money value={ov.incomeReceived} /> reçus · <Money value={ov.incomeExpected} /> prévus</> : 'Tout est encaissé'} />
        <Kpi delay={0.04} icon="ArrowUpRight" color="var(--bad)" label="Dépenses du mois" value={ov.expensesDone} sub={ov.hasPrev && ov.prevExpenses > 0 ? <>Mois dernier : <Money value={ov.prevExpenses} /></> : <>+ <Money value={ov.billsRemaining} /> à venir</>} />
        <Kpi delay={0.06} icon="Wallet" color="var(--accent)" label="Reste à vivre" value={ov.resteAVivre} sub="Après prélèvements à venir" onClick={() => nav('/budgets')} />
        <Kpi delay={0.08} icon="Coffee" color="var(--warn)" label="Budget par jour" value={ov.dailyBudget} sub={`${ov.daysLeft} jours restants, épargne réservée`} />
        <Kpi delay={0.1} icon="PiggyBank" color="#34d399" label="Épargne totale" value={bal.savings} sub={<>+<Money value={ov.savedThisMonth} /> ce mois-ci</>} onClick={() => nav('/epargne')} />
        <Kpi delay={0.12} icon="Landmark" color="#a78bfa" label="Patrimoine net" value={bal.netWorth} sub={bal.debts < 0 ? <>Dettes : <Money value={bal.debts} /></> : 'Aucune dette suivie'} onClick={() => nav('/comptes')} />
      </div>

      {/* Score de santé + taux d'épargne */}
      <Card className="mt-3 flex items-center gap-4" onClick={() => setScoreOpen(true)} delay={0.14}>
        <Ring value={score.score / 100} size={76} stroke={8}>
          <span className="num text-[22px] font-bold">{score.score}</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-muted">Santé financière</p>
          <p className="text-[18px] font-bold">{score.label}</p>
          <p className="text-[12.5px] text-muted">Taux d’épargne prévu : <b className="text-ink">{pct(Math.max(0, ov.savingsRate))}</b></p>
        </div>
        <Icon name="ChevronRight" size={18} className="text-faint" />
      </Card>

      {/* Coach */}
      {insights.length > 0 && (
        <>
          <SectionTitle action="Coach" onAction={() => nav('/coach')}>Conseils du coach</SectionTitle>
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
            {insights.slice(0, 6).map((i, k) => (
              <div key={i.id} className="w-[86%] shrink-0 snap-center"><InsightCard insight={i} delay={k * 0.04} compact /></div>
            ))}
          </div>
        </>
      )}

      {/* Budgets */}
      <SectionTitle action="Tout voir" onAction={() => nav('/budgets')}>Budgets</SectionTitle>
      <Card className="space-y-3.5">
        {ov.statuses.length === 0 && <p className="text-[14px] text-muted">Aucun budget. Crée-en un pour suivre tes catégories.</p>}
        {ov.statuses.slice(0, 4).map((s) => (
          <div key={s.budget.id}>
            <div className="mb-1.5 flex items-center gap-2.5">
              <CatIcon icon={s.category?.icon} color={s.category?.color} size={30} />
              <span className="flex-1 text-[14.5px] font-medium">{s.label}</span>
              <span className="num text-[13px] text-muted"><Money value={s.spent} decimals={false} /> / <Money value={s.effective} decimals={false} /></span>
            </div>
            <Progress value={s.pct} color={stateColor(s.state)} height={6} />
          </div>
        ))}
      </Card>
      </>)}

      {/* Prochains prélèvements */}
      <SectionTitle action="Calendrier" onAction={() => nav('/calendrier')}>Prochaines échéances</SectionTitle>
      <Card className="!py-1.5">
        {upcoming.length === 0 && <p className="py-3 text-[14px] text-muted">Rien de prévu dans les 30 prochains jours.</p>}
        {upcoming.map((p, i) => (
          <div key={p.recurring.id + p.date} className={cx('flex items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
            <CatIcon icon={p.recurring.icon ?? data.categories.find((c) => c.id === p.recurring.categoryId)?.icon} color={p.recurring.color ?? data.categories.find((c) => c.id === p.recurring.categoryId)?.color} size={36} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14.5px] font-medium">{p.recurring.name}</p>
              <p className="text-[12.5px] text-muted">{relDay(p.date, t)}{p.recurring.kind === 'income' ? ' · revenu prévu' : p.recurring.paymentMethod === 'prelevement' ? ' · prélèvement' : ''}</p>
            </div>
            <Money value={p.recurring.kind === 'income' ? p.amount : -p.amount} sign className={cx('text-[14.5px] font-semibold', p.recurring.kind === 'income' && 'text-good')} />
          </div>
        ))}
      </Card>

      {/* Dernières opérations */}
      <SectionTitle action="Historique" onAction={() => nav('/transactions')}>Dernières opérations</SectionTitle>
      <Card className="!py-1.5">
        {recent.length === 0 && (
          <div className="py-4 text-center">
            <p className="text-[14px] text-muted">Aucune opération pour l’instant.</p>
            <Button size="sm" className="mt-3" icon="Plus" onClick={() => useStore.getState().openAdd()}>Ajouter une dépense</Button>
          </div>
        )}
        {recent.map((x, i) => {
          const l = label(x)
          return (
            <div key={x.id} onClick={() => openEdit(x)} className={cx('press flex cursor-pointer items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
              <TxIcon t={x} />
              <div className="min-w-0 flex-1">
                <p className={cx('truncate text-[14.5px] font-medium', l.owed && 'text-bad')}>{l.title}</p>
                <p className="truncate text-[12.5px] text-muted">{relDay(x.date, t)} · {l.sub}</p>
              </div>
              <Money value={x.kind === 'expense' ? -x.amount : x.amount} sign={x.kind !== 'transfer'} className={cx('text-[14.5px] font-semibold', x.kind === 'income' && 'text-good', x.kind === 'transfer' && 'text-muted')} />
            </div>
          )
        })}
      </Card>

      {!essential && (<>
      {ious.open.length > 0 && (
        <Card className="mt-3 flex items-center gap-3 !p-3.5" onClick={() => nav('/remboursements')}>
          <CatIcon icon="HandCoins" color="#38bdf8" />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold">Remboursements en cours</p>
            <p className="text-[12.5px] text-muted">{ious.owed > 0 && <>On te doit <Money value={ious.owed} /></>}{ious.owed > 0 && ious.owe > 0 && ' · '}{ious.owe > 0 && <>Tu dois <Money value={ious.owe} /></>}{ious.late.length > 0 && <span className="text-bad"> · {ious.late.length} en retard</span>}</p>
          </div>
          <Icon name="ChevronRight" size={18} className="text-faint" />
        </Card>
      )}
      {(t.slice(5, 7) === '12' || t.slice(5, 7) === '01') && (
        <Card className="mt-3 flex items-center gap-3 !p-3.5" onClick={() => nav('/bilan-annee')}>
          <CatIcon icon="PartyPopper" color="#f472b6" />
          <div className="min-w-0 flex-1"><p className="text-[14.5px] font-semibold">Ton année {t.slice(5, 7) === '12' ? t.slice(0, 4) : Number(t.slice(0, 4)) - 1} avec Pécule</p><p className="text-[12.5px] text-muted">Ton bilan animé est prêt</p></div>
          <Icon name="ChevronRight" size={18} className="text-faint" />
        </Card>
      )}

      {/* Accès rapides */}
      <SectionTitle>Accès rapides</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {[
          ['ChartPie', 'Statistiques', '/stats', '#60a5fa'],
          ['Calculator', 'Simulateur', '/simulateur', '#a78bfa'],
          ['Repeat', 'Abonnements', '/abonnements', '#f472b6', forgotten],
          ['CalendarDays', 'Calendrier', '/calendrier', '#fbbf24'],
          ['Trophy', 'Défis', '/defis', '#34d399'],
          ['Sparkles', 'Coach', '/coach', '#7c80ff'],
        ].map(([icon, l, to, color, badge], k) => (
          <Card key={to as string} delay={k * 0.03} onClick={() => nav(to as string)} className="relative flex flex-col items-center gap-2 !p-3.5 text-center">
            <CatIcon icon={icon as string} color={color as string} size={42} />
            <span className="text-[12.5px] font-semibold">{l}</span>
            {badge ? <Badge tone="bad" className="absolute right-2 top-2">{badge as number}</Badge> : null}
          </Card>
        ))}
      </div>
      </>)}

      <ScoreSheet open={scoreOpen} onClose={() => setScoreOpen(false)} score={score} />
    </div>
  )
}

function Kpi({ icon, color, label, value, sub, onClick, delay }: { icon: string; color: string; label: string; value: number; sub?: React.ReactNode; onClick?: () => void; delay?: number }) {
  return (
    <Card delay={delay} onClick={onClick} className="!p-3.5">
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}><Icon name={icon} size={15} /></span>
        <span className="text-[12px] font-medium leading-tight text-muted">{label}</span>
      </div>
      <Amount value={value} className={cx('block text-[20px] font-bold tracking-tight', value < 0 && 'text-bad')} />
      {sub && <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted">{sub}</p>}
    </Card>
  )
}

export function ScoreSheet({ open, onClose, score }: { open: boolean; onClose: () => void; score: ReturnType<typeof healthScore> }) {
  return (
    <Sheet open={open} onClose={onClose} title="Score de santé financière">
      <div className="flex flex-col items-center py-3">
        <Ring value={score.score / 100} size={132} stroke={12}>
          <div className="text-center"><p className="num text-[38px] font-bold leading-none">{score.score}</p><p className="text-[12px] text-muted">sur 100</p></div>
        </Ring>
        <p className="mt-3 text-[18px] font-bold">{score.label}</p>
        <p className="mt-1 max-w-xs text-center text-[13px] text-muted">Calculé localement à partir de 5 critères, sans jugement : il sert à repérer tes leviers de progression.</p>
      </div>
      <div className="space-y-3 pb-4">
        {score.parts.map((p) => (
          <div key={p.key} className="rounded-2xl bg-surface-2 p-3.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[14.5px] font-semibold">{p.label}</span>
              <span className="num text-[13px] font-semibold text-muted">{p.score} / {p.max}</span>
            </div>
            <Progress value={p.score / p.max} height={6} color={p.score / p.max >= 0.7 ? 'var(--good)' : p.score / p.max >= 0.4 ? 'var(--warn)' : 'var(--bad)'} />
            <p className="mt-2 text-[13px] leading-relaxed text-muted">{p.detail}</p>
            <p className="mt-1 flex gap-1.5 text-[13px] leading-relaxed"><Icon name="Sparkles" size={14} className="mt-0.5 shrink-0 text-accent" />{p.tip}</p>
          </div>
        ))}
      </div>
    </Sheet>
  )
}

export { stateLabel, Pill }
