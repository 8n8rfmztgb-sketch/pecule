import { SpaceLinks } from '../components/SpaceLinks'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Goal } from '../lib/types'
import { alive, balancesSummary, goalSaved, goalStats, isSavings, monthOverview } from '../lib/finance'
import { GOAL_PRESETS } from '../lib/defaults'
import { addMonths, fmt, fmtDate, monthName, parseAmount, pct, round2, today } from '../lib/utils'
import { Icon, PICKABLE_ICONS } from '../components/icons'
import { Amount, Badge, Button, Card, Empty, Field, IconButton, Money, Page, Progress, Range, Ring, SectionTitle, Segmented, Sheet, Toggle, cx, useConfirm } from '../components/ui'
import { SavingsProductsSheet, SavingsProductsStrip } from '../components/SavingsProducts'
import { Area, AreaChart, ChartTooltip, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, axisProps, compactEur } from '../components/charts'

export default function Goals() {
  const data = useData()
  const [detail, setDetail] = useState<string | null>(null)
  const [edit, setEdit] = useState<Partial<Goal> | null>(null)
  const [products, setProducts] = useState(false)
  const goals = alive(data.goals).filter((g) => !g.archived).sort((a, b) => a.priority - b.priority)
  const archived = alive(data.goals).filter((g) => g.archived)
  const bal = balancesSummary(data)
  const ov = monthOverview(data)
  const totalTarget = goals.reduce((a, g) => a + g.target, 0)
  const totalSaved = goals.reduce((a, g) => a + goalSaved(data, g), 0)

  return (
    <Page title="Épargne" right={<IconButton name="Plus" label="Nouvel objectif" onClick={() => setEdit({})} />}>
      <SpaceLinks space="epargne" />
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="grad-hero relative overflow-hidden rounded-[26px] p-5 text-white">
        <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
        <p className="text-[13px] text-white/75">Épargne totale</p>
        <Amount value={bal.savings} className="block text-[36px] font-bold leading-tight" />
        <div className="mt-3 grid grid-cols-2 gap-3 text-[12.5px]">
          <div className="rounded-2xl bg-white/12 p-2.5"><p className="text-white/70">Ce mois-ci</p><p className="num text-[16px] font-semibold"><Money value={ov.savedThisMonth} /> / <Money value={ov.savingsTarget} decimals={false} /></p></div>
          <div className="rounded-2xl bg-white/12 p-2.5"><p className="text-white/70">Objectifs financés</p><p className="num text-[16px] font-semibold">{totalTarget ? pct(totalSaved / totalTarget) : '—'}</p></div>
        </div>
        <Progress className="mt-3 !bg-white/20" value={ov.savingsTarget ? ov.savedThisMonth / ov.savingsTarget : 0} color="#fff" />
      </motion.div>
      <p className="mt-2 px-1 text-[12px] text-faint">Les versements vers l’épargne sont des transferts : ils ne sont jamais comptés comme des dépenses.</p>

      <SectionTitle action="Gérer" onAction={() => setProducts(true)}>Mes produits d’épargne</SectionTitle>
      <SavingsProductsStrip onEdit={() => setProducts(true)} />

      <SectionTitle>Mes objectifs</SectionTitle>
      {goals.length === 0 ? <Empty icon="Target" title="Aucun objectif" text="Voiture, vacances, projet perso… donne un cap à ton épargne." action="Créer un objectif" onAction={() => setEdit({})} /> : (
        <div className="space-y-3">{goals.map((g, i) => <GoalCard key={g.id} g={g} delay={i * 0.05} onOpen={() => setDetail(g.id)} />)}</div>
      )}

      {archived.length > 0 && (
        <>
          <SectionTitle>Objectifs atteints</SectionTitle>
          <Card className="!py-1">
            {archived.map((g) => (
              <div key={g.id} onClick={() => setDetail(g.id)} className="press flex cursor-pointer items-center gap-3 py-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${g.color} 18%, transparent)`, color: g.color }}><Icon name="Trophy" size={17} /></span>
                <span className="flex-1 text-[14.5px] font-medium">{g.name}</span>
                <Money value={g.target} className="text-[13px] text-muted" />
              </div>
            ))}
          </Card>
        </>
      )}

      <GoalDetail id={detail} onClose={() => setDetail(null)} onEdit={(g) => { setDetail(null); setEdit(g) }} />
      <GoalForm value={edit} onClose={() => setEdit(null)} />
      <SavingsProductsSheet open={products} onClose={() => setProducts(false)} />
    </Page>
  )
}

function GoalCard({ g, onOpen, delay }: { g: Goal; onOpen: () => void; delay: number }) {
  const data = useData()
  const st = goalStats(data, g)
  return (
    <Card delay={delay} onClick={onOpen} className="relative overflow-hidden">
      <div className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full opacity-25 blur-2xl" style={{ background: g.color }} />
      <div className="flex items-center gap-4">
        <Ring value={st.pct} size={70} stroke={7} color={g.color}>
          <span className="grid h-11 w-11 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${g.color} 16%, transparent)`, color: g.color }}><Icon name={g.icon} size={22} /></span>
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[16px] font-semibold">{g.name}</p>
            {st.achieved ? <Badge tone="good">Atteint</Badge> : !st.onTrack ? <Badge tone="warn">En retard</Badge> : null}
          </div>
          <p className="text-[14px]"><Money value={st.saved} className="font-bold" /> <span className="text-muted">/ <Money value={g.target} decimals={false} /></span></p>
          <p className="text-[12px] text-muted">{st.achieved ? 'Bravo !' : st.estimatedDate ? `Estimé ${monthName(st.estimatedDate.slice(0, 7))} · ${fmt(st.pace, { decimals: false })}/mois` : 'Définis un versement mensuel'}</p>
        </div>
        <span className="num text-[18px] font-bold" style={{ color: g.color }}>{Math.round(st.pct * 100)}%</span>
      </div>
    </Card>
  )
}

function GoalDetail({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (g: Goal) => void }) {
  const data = useData()
  const g = data.goals.find((x) => x.id === id)
  const { upsert, addTx, toast, setCelebrate, remove } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [mode, setMode] = useState<'in' | 'out'>('in')
  const [amount, setAmount] = useState('')
  const [sim, setSim] = useState<number | null>(null)
  const accounts = alive(data.accounts).filter((a) => !a.archived && a.type !== 'credit')
  const [from, setFrom] = useState(accounts.find((a) => a.type === 'courant')?.id ?? accounts[0]?.id)
  const st = g ? goalStats(data, g) : null
  const monthly = sim ?? (g?.monthlyPlan || 50)

  const projection = useMemo(() => {
    if (!g || !st) return []
    const pts = []
    let v = st.saved
    for (let i = 0; i <= Math.min(60, Math.max(12, (Number.isFinite(st.monthsToGo) ? st.monthsToGo : 24) + 3)); i++) {
      pts.push({ date: addMonths(today(), i), actuel: round2(Math.min(v, g.target * 1.2)), simule: round2(Math.min(st.saved + monthly * i, g.target * 1.2)) })
      v += st.pace
    }
    return pts
  }, [g, st?.saved, st?.pace, monthly])

  if (!g || !st) return <Sheet open={false} onClose={onClose}>{null}</Sheet>
  const months = st.remaining > 0 ? Math.ceil(st.remaining / Math.max(1, monthly)) : 0

  const move = () => {
    const amt = parseAmount(amount)
    // Coffre virtuel : on réserve ou libère, sans virement (aucune double comptabilité)
    if (g.vault) {
      if (!Number.isFinite(amt) || amt <= 0) return
      if (mode === 'out' && amt > st.saved) { toast('Montant supérieur à ce qui est réservé', 'error'); return }
      const next = round2(st.saved + (mode === 'in' ? amt : -amt))
      upsert('goals', { ...g, initialAmount: next, ...(mode === 'in' && st.saved < g.target && next >= g.target ? { achievedAt: new Date().toISOString() } : {}) })
      setAmount('')
      toast(mode === 'in' ? `${fmt(amt)} réservés dans « ${g.name} »` : `${fmt(amt)} libérés`)
      return
    }
    if (!Number.isFinite(amt) || amt <= 0 || !from || !g.accountId) return
    if (mode === 'out' && amt > st.saved) { toast('Montant supérieur à l’épargne de l’objectif', 'error'); return }
    const before = st.saved
    addTx({ kind: 'transfer', amount: amt, date: today(), accountId: mode === 'in' ? from : g.accountId, toAccountId: mode === 'in' ? g.accountId : from, goalId: g.id, description: mode === 'in' ? `Épargne · ${g.name}` : `Retrait · ${g.name}`, paymentMethod: 'virement' })
    setAmount('')
    if (mode === 'in' && before < g.target && before + amt >= g.target) {
      upsert('goals', { ...g, achievedAt: new Date().toISOString() })
      setCelebrate({ title: 'Objectif atteint !', subtitle: `« ${g.name} » : ${fmt(before + amt)} réunis. Félicitations !` })
    } else toast(mode === 'in' ? `${fmt(amt)} ajoutés à « ${g.name} »` : `${fmt(amt)} retirés`)
  }

  return (
    <Sheet open={Boolean(id)} onClose={onClose} title={g.name} full>
      {node}
      <div className="space-y-4 py-2">
        <div className="flex items-center gap-4">
          <Ring value={st.pct} size={96} stroke={9} color={g.color}><span style={{ color: g.color }}><Icon name={g.icon} size={34} /></span></Ring>
          <div className="grid flex-1 grid-cols-2 gap-2 text-[12px]">
            <Mini label="Épargné" value={<Money value={st.saved} />} />
            <Mini label="Restant" value={<Money value={st.remaining} />} />
            <Mini label="Objectif" value={<Money value={g.target} />} />
            <Mini label="Progression" value={pct(st.pct)} />
            <Mini label="Date souhaitée" value={g.targetDate ? fmtDate(g.targetDate) : '—'} />
            <Mini label="Date estimée" value={st.estimatedDate ? monthName(st.estimatedDate.slice(0, 7)) : '—'} />
          </div>
        </div>
        {st.monthlyNeeded !== undefined && st.remaining > 0 && (
          <div className={cx('rounded-2xl p-3 text-[13.5px]', st.onTrack ? 'bg-good/10' : 'bg-warn/10')}>
            Pour tenir ta date, mets de côté <b><Money value={st.monthlyNeeded} /></b> par mois. {st.onTrack ? 'Ton plan actuel suffit 👍' : `Ton plan actuel (${fmt(st.pace)}) ne suffit pas.`}
          </div>
        )}

        <Card className="!p-3.5">
          <Segmented value={mode} onChange={setMode} options={g.vault ? [{ value: 'in', label: 'Réserver' }, { value: 'out', label: 'Libérer' }] : [{ value: 'in', label: 'Ajouter' }, { value: 'out', label: 'Retirer' }]} />
          {g.vault && <p className="mt-2 text-[12.5px] leading-snug text-muted">Coffre virtuel sur {alive(data.accounts).find((a) => a.id === g.accountId)?.name ?? 'ton compte'} : l’argent ne bouge pas, il est juste retiré de ton disponible.</p>}
          <div className="mt-3 flex gap-2">
            <div className="relative flex-1"><input className="field num pr-9" inputMode="decimal" placeholder="Montant" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span></div>
            {!g.vault && <select className="field !w-[42%]" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Compte">
              {accounts.filter((a) => a.id !== g.accountId).map((a) => <option key={a.id} value={a.id}>{mode === 'in' ? 'Depuis ' : 'Vers '}{a.name}</option>)}
            </select>}
          </div>
          <div className="mt-2 flex gap-2">
            {[20, 50, 100, g.monthlyPlan].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map((v) => <button key={v} onClick={() => setAmount(String(v))} className="press rounded-full bg-surface-2 px-3 py-1 text-[12.5px] font-semibold">{fmt(v, { decimals: false })}</button>)}
          </div>
          <Button className="mt-3 w-full" icon={mode === 'in' ? 'PiggyBank' : 'ArrowUpRight'} onClick={move} disabled={!g.vault && !g.accountId}>{g.vault ? (mode === 'in' ? 'Réserver' : 'Libérer') : mode === 'in' ? 'Mettre de côté' : 'Retirer'}</Button>
          {!g.vault && !g.accountId && <p className="mt-2 text-[12px] text-bad">Associe un compte d’épargne à cet objectif (Modifier).</p>}
        </Card>

        <div>
          <p className="mb-1 px-1 text-[14px] font-semibold">Simulation</p>
          <p className="mb-2 px-1 text-[13px] text-muted">En épargnant <b className="text-ink"><Money value={monthly} decimals={false} /></b> par mois : objectif atteint {months === 0 ? 'dès maintenant' : <>en <b className="text-ink">{months} mois</b> ({monthName(addMonths(today(), months).slice(0, 7))})</>}.</p>
          <div className="px-1"><Range value={monthly} min={10} max={Math.max(600, Math.ceil(st.remaining / 3 / 10) * 10)} step={10} onChange={setSim} /></div>
          <div className="mt-3 h-44">
            <ResponsiveContainer>
              <AreaChart data={projection} margin={{ left: -8, right: 6, top: 6 }}>
                <defs>
                  <linearGradient id="gsim" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={g.color} stopOpacity={0.35} /><stop offset="100%" stopColor={g.color} stopOpacity={0} /></linearGradient>
                </defs>
                <XAxis dataKey="date" {...axisProps} tickFormatter={(d) => monthName(d.slice(0, 7)).slice(0, 4)} interval="preserveStartEnd" minTickGap={30} />
                <YAxis {...axisProps} tickFormatter={compactEur} width={46} />
                <Tooltip content={<ChartTooltip names={{ simule: 'Simulation', actuel: 'Plan actuel' }} labelFormat={(d: string) => monthName(d.slice(0, 7))} />} />
                <ReferenceLine y={g.target} stroke={g.color} strokeDasharray="4 4" />
                <Area dataKey="simule" type="monotone" stroke={g.color} strokeWidth={2.4} fill="url(#gsim)" />
                <Area dataKey="actuel" type="monotone" stroke="var(--faint)" strokeDasharray="4 4" fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {st.sims.filter((_, i) => i % 2 === 0 || i === 3).slice(0, 3).map((s) => (
              <button key={s.monthly} onClick={() => setSim(s.monthly)} className="press rounded-2xl bg-surface-2 p-2.5 text-center">
                <p className="num text-[14px] font-bold"><Money value={s.monthly} decimals={false} />/m</p>
                <p className="text-[11.5px] text-muted">{s.months} mois</p>
              </button>
            ))}
          </div>
          {sim !== null && sim !== g.monthlyPlan && <Button variant="secondary" className="mt-3 w-full" onClick={() => { upsert('goals', { ...g, monthlyPlan: sim }); toast('Versement mensuel mis à jour') }}>Adopter {fmt(sim, { decimals: false })} par mois</Button>}
        </div>

        <div className="grid grid-cols-2 gap-2 pb-4">
          <Button variant="secondary" icon="Pencil" onClick={() => onEdit(g)}>Modifier</Button>
          {st.achieved && !g.archived ? <Button icon="Trophy" onClick={() => { upsert('goals', { ...g, archived: true }); onClose(); toast('Objectif archivé') }}>Archiver</Button>
            : <Button variant="danger" icon="Trash2" onClick={async () => { if (await confirm({ title: 'Supprimer cet objectif ?', text: 'Les virements déjà effectués restent sur tes comptes.', confirm: 'Supprimer', danger: true })) { remove('goals', g.id); onClose() } }}>Supprimer</Button>}
        </div>
      </div>
    </Sheet>
  )
}

function Mini({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-xl bg-surface-2 px-2.5 py-1.5"><p className="text-[10.5px] text-muted">{label}</p><p className="num truncate text-[13px] font-semibold">{value}</p></div>
}

const COLORS = ['#34d399', '#38bdf8', '#a78bfa', '#f472b6', '#fbbf24', '#f97362', '#7c80ff', '#2dd4bf']

function GoalForm({ value, onClose }: { value: Partial<Goal> | null; onClose: () => void }) {
  const data = useData()
  const { upsert, toast } = useStore.getState()
  const savingsAcc = alive(data.accounts).filter(isSavings)
  const allAcc = alive(data.accounts).filter((a) => !a.archived && a.type !== 'credit')
  const [f, setF] = useState<Partial<Goal>>({})
  const [target, setTarget] = useState('')
  const [initial, setInitial] = useState('')
  const [plan, setPlan] = useState('')
  const [k, setK] = useState('')
  const key = value ? value.id ?? 'new' : ''
  if (key !== k) {
    setK(key)
    if (value) {
      setF({ icon: 'Target', color: COLORS[0], accountId: savingsAcc[0]?.id, priority: alive(data.goals).length + 1, ...value })
      setTarget(value.target ? String(value.target) : '')
      setInitial(value.initialAmount ? String(value.initialAmount).replace('.', ',') : '')
      setPlan(value.monthlyPlan ? String(value.monthlyPlan) : '')
    }
  }
  const t = parseAmount(target), p = parseAmount(plan || '0'), ini = parseAmount(initial || '0')
  const valid = f.name?.trim() && Number.isFinite(t) && t > 0 && Number.isFinite(p) && p >= 0 && Number.isFinite(ini)
  const save = () => {
    if (!valid) return
    upsert('goals', { ...f, name: f.name!.trim(), target: t, monthlyPlan: p, initialAmount: ini } as any)
    toast(f.id ? 'Objectif mis à jour' : 'Objectif créé 🎯')
    onClose()
  }
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={f.id ? 'Modifier l’objectif' : 'Nouvel objectif'} full footer={<Button className="w-full" onClick={save} disabled={!valid}>Enregistrer</Button>}>
      <div className="space-y-4 py-2">
        {!f.id && (
          <div className="grid grid-cols-3 gap-2">
            {GOAL_PRESETS.map((pr) => (
              <button key={pr.kind} onClick={() => setF({ ...f, name: pr.name, icon: pr.icon, color: pr.color, kind: pr.kind as any })} className={cx('press flex flex-col items-center gap-1.5 rounded-2xl p-2.5 text-center ring-1', f.kind === pr.kind ? 'bg-surface-2 ring-accent' : 'ring-line')}>
                <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${pr.color} 16%, transparent)`, color: pr.color }}><Icon name={pr.icon} size={20} /></span>
                <span className="text-[11.5px] font-medium leading-tight">{pr.name}</span>
              </button>
            ))}
          </div>
        )}
        <Field label="Nom"><input className="field" value={f.name ?? ''} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ex. Four professionnel" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant visé"><input className="field num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="2 000" /></Field>
          <Field label={f.vault ? 'Déjà réservé' : 'Déjà épargné'}><input className="field num" inputMode="decimal" value={initial} onChange={(e) => setInitial(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="0" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Versement mensuel"><input className="field num" inputMode="decimal" value={plan} onChange={(e) => setPlan(e.target.value.replace(/[^0-9.,]/g, ''))} placeholder="100" /></Field>
          <Field label="Date souhaitée"><input type="date" className="field" value={f.targetDate ?? ''} onChange={(e) => setF({ ...f, targetDate: e.target.value || undefined })} /></Field>
        </div>
        <Toggle checked={Boolean(f.vault)} onChange={(v) => setF({ ...f, vault: v, accountId: v ? (allAcc.find((a) => a.type === 'courant')?.id ?? allAcc[0]?.id) : savingsAcc[0]?.id })} label="Coffre virtuel" desc="L’argent reste sur ton compte, mais il est mis de côté dans Pécule : il n’est plus compté comme disponible. Aucun virement." />
        <Field label={f.vault ? 'Compte où l’argent est réservé' : 'Compte d’épargne associé'} hint={f.vault || savingsAcc.length ? undefined : 'Crée un livret dans Comptes pour y verser ton épargne.'}>
          <select className="field" value={f.accountId ?? ''} onChange={(e) => setF({ ...f, accountId: e.target.value })}>
            {(f.vault ? allAcc : savingsAcc).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="Icône et couleur">
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
            {PICKABLE_ICONS.map((ic) => <button key={ic} onClick={() => setF({ ...f, icon: ic })} className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', f.icon === ic ? 'bg-accent text-white' : 'bg-surface-2')}><Icon name={ic} size={18} /></button>)}
          </div>
          <div className="mt-2 flex gap-2">
            {COLORS.map((c) => <button key={c} aria-label={c} onClick={() => setF({ ...f, color: c })} className={cx('h-8 w-8 rounded-full ring-offset-2 ring-offset-[var(--surface-solid)]', f.color === c && 'ring-2 ring-ink')} style={{ background: c }} />)}
          </div>
        </Field>
      </div>
    </Sheet>
  )
}
