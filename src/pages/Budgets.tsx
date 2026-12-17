import { SpaceLinks } from '../components/SpaceLinks'
import { motion } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Budget } from '../lib/types'
import { alive, allBudgetStatus, monthlyPlan, proposeAllocation, type BudgetStatus } from '../lib/finance'
import { capitalize, fmt, monthKey, monthName, parseAmount, pct, shiftMonth, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { TightModeSelector } from '../components/TightMode'
import { Badge, Button, Card, CatIcon, Empty, Field, IconButton, Money, Page, Progress, Ring, SectionTitle, Sheet, Toggle, cx, stateColor, stateLabel, useConfirm } from '../components/ui'

export default function Budgets() {
  const data = useData()
  const cur = monthKey(today())
  const [mk, setMk] = useState(cur)
  const [edit, setEdit] = useState<Partial<Budget> | null>(null)
  const ref = mk === cur ? today() : mk + '-28'
  const statuses = useMemo(() => allBudgetStatus(data, ref, mk), [data, mk, ref])
  const plan = useMemo(() => monthlyPlan(data, mk), [data, mk])
  const alloc = useMemo(() => proposeAllocation(data), [data])
  const totalB = sum(statuses.map((s) => s.effective))
  const totalS = sum(statuses.map((s) => s.spent))
  const counts = { ok: statuses.filter((s) => s.state === 'ok').length, watch: statuses.filter((s) => s.state === 'watch').length, over: statuses.filter((s) => s.state === 'over').length }

  return (
    <Page title="Budgets" back right={<IconButton name="Plus" label="Nouveau budget" onClick={() => setEdit({ amount: 50, rollover: false })} />}>
      <SpaceLinks space="depenses" />
      <div className="mb-3 flex items-center justify-between">
        <button aria-label="Mois précédent" onClick={() => setMk(shiftMonth(mk, -1))} className="press glass grid h-9 w-9 place-items-center rounded-full"><Icon name="ChevronLeft" size={18} /></button>
        <span className="text-[15px] font-semibold">{capitalize(monthName(mk))}</span>
        <button aria-label="Mois suivant" disabled={mk >= cur} onClick={() => setMk(shiftMonth(mk, 1))} className="press glass grid h-9 w-9 place-items-center rounded-full disabled:opacity-30"><Icon name="ChevronRight" size={18} /></button>
      </div>

      <Card className="flex items-center gap-4">
        <Ring value={totalB ? totalS / totalB : 0} size={92} stroke={9} color={totalS > totalB ? 'var(--bad)' : undefined}>
          <div className="text-center"><p className="num text-[17px] font-bold">{totalB ? Math.round((totalS / totalB) * 100) : 0} %</p><p className="text-[10.5px] text-muted">utilisés</p></div>
        </Ring>
        <div className="flex-1 space-y-1.5">
          <p className="text-[13px] text-muted">Dépensé sur les budgets</p>
          <p className="text-[20px] font-bold"><Money value={totalS} /> <span className="text-[14px] font-medium text-muted">/ <Money value={totalB} /></span></p>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="good">{counts.ok} maîtrisé{counts.ok > 1 ? 's' : ''}</Badge>
            {counts.watch > 0 && <Badge tone="warn">{counts.watch} à surveiller</Badge>}
            {counts.over > 0 && <Badge tone="bad">{counts.over} dépassé{counts.over > 1 ? 's' : ''}</Badge>}
          </div>
        </div>
      </Card>

      <SectionTitle>Par catégorie</SectionTitle>
      {statuses.length === 0 ? (
        <Empty icon="Gauge" title="Aucun budget" text="Fixe une limite mensuelle par catégorie pour être alerté avant de la dépasser." action="Créer un budget" onAction={() => setEdit({ amount: 50, rollover: false })} />
      ) : (
        <div className="space-y-3">{statuses.map((s, i) => <BudgetCard key={s.budget.id} s={s} delay={i * 0.04} current={mk === cur} onEdit={() => setEdit(s.budget)} />)}</div>
      )}

      <SectionTitle>Mode mois serré</SectionTitle>
      <Card className="space-y-2">
        <p className="text-[13px] text-muted">En automatique, il s’active dès que ton solde prévu en fin de mois passe dans le rouge, et propose des budgets réduits.</p>
        <TightModeSelector />
      </Card>

      <SectionTitle>Plan mensuel</SectionTitle>
      <Card className="space-y-2 text-[14px]">
        <PlanLine label="Revenus prévus" value={plan.income} positive />
        <PlanLine label="Charges fixes" value={-plan.fixed} />
        <PlanLine label="Budgets" value={-plan.budgets} />
        <PlanLine label="Autres dépenses (estimation)" value={-plan.other} hint />
        <div className="h-px bg-line" />
        <PlanLine label="Capacité d’épargne" value={plan.left} bold />
        <p className="pt-1 text-[12px] text-faint">Ajuste l’estimation des autres dépenses dans Réglages › Profil.</p>
      </Card>

      <SectionTitle>Répartition conseillée</SectionTitle>
      <Card>
        <div className="mb-3 flex h-3 overflow-hidden rounded-full">
          {alloc.items.filter((i) => i.amount > 0).map((i) => (
            <motion.div key={i.key} initial={{ width: 0 }} animate={{ width: `${(i.amount / Math.max(1, alloc.income)) * 100}%` }} transition={{ duration: 0.9 }} style={{ background: i.color }} />
          ))}
        </div>
        <div className="space-y-2">
          {alloc.items.map((i) => (
            <div key={i.key} className="flex items-center gap-2.5 text-[14px]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
              <span className="flex-1">{i.label}</span>
              <span className="text-[12px] text-faint">{pct(i.amount / Math.max(1, alloc.income))}</span>
              <Money value={i.amount} className="w-20 text-right font-semibold" />
            </div>
          ))}
        </div>
        <div className="mt-3 space-y-1.5 rounded-2xl bg-accent/8 p-3">
          {alloc.rationale.map((r) => <p key={r} className="flex gap-2 text-[13px] leading-relaxed"><Icon name="Sparkles" size={14} className="mt-0.5 shrink-0 text-accent" />{r}</p>)}
        </div>
        <Button className="mt-3 w-full" variant={data.settings.monthlySavingsTarget === alloc.savings ? 'secondary' : 'primary'} icon="Check"
          onClick={() => { useStore.getState().updateSettings({ monthlySavingsTarget: alloc.savings }); useStore.getState().toast(`Objectif d’épargne mensuel : ${fmt(alloc.savings)}`) }}>
          {data.settings.monthlySavingsTarget === alloc.savings ? 'Répartition appliquée' : `Appliquer (${fmt(alloc.savings)} d’épargne/mois)`}
        </Button>
      </Card>

      <BudgetSheet value={edit} onClose={() => setEdit(null)} />
    </Page>
  )
}

function PlanLine({ label, value, bold, positive, hint }: { label: string; value: number; bold?: boolean; positive?: boolean; hint?: boolean }) {
  return (
    <div className={cx('flex justify-between', bold && 'text-[15px] font-bold')}>
      <span className={cx(!bold && 'text-muted')}>{label}{hint && <Badge className="ml-1.5">estimation</Badge>}</span>
      <Money value={value} className={cx(positive && 'text-good', bold && value >= 0 && 'text-good', bold && value < 0 && 'text-bad')} />
    </div>
  )
}

function BudgetCard({ s, onEdit, delay, current }: { s: BudgetStatus; onEdit: () => void; delay: number; current: boolean }) {
  const color = stateColor(s.state)
  const expectedPct = s.effective > 0 ? Math.min(1, s.expectedByNow / s.effective) : 0
  return (
    <Card delay={delay} onClick={onEdit}>
      <div className="flex items-center gap-3">
        <CatIcon icon={s.category?.icon} color={s.category?.color} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-[15.5px] font-semibold">{s.label}</p>
            <Badge tone={s.state === 'over' ? 'bad' : s.state === 'watch' ? 'warn' : 'good'}>{stateLabel(s.state)}</Badge>
          </div>
          <p className="text-[12.5px] text-muted">{s.budget.subcategory ? `${s.category?.name} › ${s.budget.subcategory}` : 'Toute la catégorie'}{s.carry > 0 ? ` · +${fmt(s.carry)} reportés` : ''}</p>
        </div>
        <div className="text-right">
          <Money value={s.remaining} className={cx('block text-[16px] font-bold', s.remaining < 0 && 'text-bad')} />
          <span className="text-[11.5px] text-muted">{s.remaining >= 0 ? 'restants' : 'de dépassement'}</span>
        </div>
      </div>
      <div className="relative mt-3">
        <Progress value={s.pct} color={color} height={10} />
        {current && expectedPct > 0 && expectedPct < 1 && (
          <div className="absolute -top-1 h-[18px] w-0.5 rounded bg-ink/60" style={{ left: `${expectedPct * 100}%` }} title="Rythme régulier" />
        )}
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
        <Stat label="Consommé" value={pct(s.pct)} />
        <Stat label={current ? 'Par jour' : 'Dépensé'} value={current ? fmt(s.perDay) : fmt(s.spent)} />
        <Stat label={current ? 'Projection' : 'Budget'} value={current ? fmt(s.projected, { decimals: false }) : fmt(s.effective)} tone={current && s.projected > s.effective ? 'bad' : undefined} />
      </div>
      {current && s.state !== 'ok' && (
        <p className="mt-2.5 flex gap-1.5 text-[12.5px] leading-relaxed text-muted">
          <Icon name="Gauge" size={14} className="mt-0.5 shrink-0" style={{ color }} />
          {s.state === 'over' ? `Dépassement de ${fmt(-s.remaining)}. Compense sur une autre catégorie d’ici la fin du mois.` : `Rythme ${s.pace > 1 ? `${Math.round((s.pace - 1) * 100)} % plus rapide que prévu` : 'élevé'} : à ce rythme, ${s.projected > s.effective ? `dépassement estimé de ${fmt(s.projected - s.effective)} en fin de mois` : 'tu frôles la limite'}. Il te reste ${fmt(s.perDay)} par jour.`}
        </p>
      )}
    </Card>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'bad' }) {
  return (
    <div className="rounded-xl bg-surface-2 px-1 py-1.5">
      <p className="text-[10.5px] text-muted">{label}</p>
      <p className={cx('num text-[13px] font-semibold', tone === 'bad' && 'text-bad')}>{useStore.getState().data?.settings.hideAmounts && value.includes('€') ? '•••' : value}</p>
    </div>
  )
}

function BudgetSheet({ value, onClose }: { value: Partial<Budget> | null; onClose: () => void }) {
  const data = useData()
  const { upsert, remove, toast } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [f, setF] = useState<Partial<Budget>>({})
  const [amount, setAmount] = useState('')
  const open = Boolean(value)
  const key = value?.id ?? 'new'
  const [lastKey, setLastKey] = useState('')
  if (open && key !== lastKey) { setLastKey(key); setF(value!); setAmount(String(value!.amount ?? '').replace('.', ',')) }
  if (!open && lastKey) setLastKey('')
  const cats = alive(data.categories).filter((c) => c.kind === 'expense')
  const cat = cats.find((c) => c.id === f.categoryId)
  const amt = parseAmount(amount)
  const valid = f.categoryId && Number.isFinite(amt) && amt > 0
  const dup = alive(data.budgets).some((b) => b.id !== f.id && b.categoryId === f.categoryId && (b.subcategory ?? '') === (f.subcategory ?? ''))

  const save = () => {
    if (!valid || dup) return
    upsert('budgets', { ...f, amount: amt, startMonth: f.startMonth ?? monthKey(today()) } as any)
    toast(f.id ? 'Budget mis à jour' : 'Budget créé')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title={f.id ? 'Modifier le budget' : 'Nouveau budget'} footer={
      <div className="flex gap-2">
        {f.id && <Button variant="danger" icon="Trash2" className="w-14 !px-0" onClick={async () => { if (await confirm({ title: 'Supprimer ce budget ?', confirm: 'Supprimer', danger: true })) { remove('budgets', f.id!); onClose(); toast('Budget supprimé') } }}><span className="sr-only">Supprimer</span></Button>}
        <Button className="flex-1" onClick={save} disabled={!valid || dup}>Enregistrer</Button>
      </div>}>
      {node}
      <div className="space-y-4 py-2">
        <Field label="Catégorie" error={dup ? 'Un budget existe déjà pour cette catégorie.' : undefined}>
          <select className="field" value={f.categoryId ?? ''} onChange={(e) => setF({ ...f, categoryId: e.target.value, subcategory: undefined })}>
            <option value="">Choisir…</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {cat && cat.subcategories.length > 0 && (
          <Field label="Limiter à une sous-catégorie (facultatif)">
            <select className="field" value={f.subcategory ?? ''} onChange={(e) => setF({ ...f, subcategory: e.target.value || undefined })}>
              <option value="">Toute la catégorie</option>
              {cat.subcategories.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        )}
        <Field label="Montant mensuel">
          <div className="relative"><input className="field num pr-9" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span></div>
        </Field>
        <Toggle checked={Boolean(f.rollover)} onChange={(v) => setF({ ...f, rollover: v })} label="Reporter le montant non utilisé" desc="Ce qui n’est pas dépensé s’ajoute au mois suivant." />
      </div>
    </Sheet>
  )
}
