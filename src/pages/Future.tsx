// « Mon avenir » : ce que Pécule t'a fait gagner, projection du patrimoine,
// centre de décision (scénarios, stress test, journal) et droits à vérifier.

import { SpaceLinks } from '../components/SpaceLinks'
import { useMemo, useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Scenario, ScenarioItem } from '../lib/types'
import { alive } from '../lib/finance'
import { STRESS_TESTS, decisionEffect, gainsCounter, rightsToCheck, simulateScenarios, wealthProjection } from '../lib/wealth'
import { capitalize, fmt, fmtDate, monthName, parseAmount, round2, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Field, Money, Page, SectionTitle, Segmented, Sheet, cx, haptic, useConfirm } from '../components/ui'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from '../components/charts'

export default function Future() {
  const data = useData()
  const t = today()
  const gains = useMemo(() => gainsCounter(data, t), [data, t])
  const proj = useMemo(() => wealthProjection(data, t), [data, t])
  const rights = useMemo(() => rightsToCheck(data), [data])
  const scenarios = alive(data.scenarios ?? [])
  const [picked, setPicked] = useState<string[]>([])
  const [stress, setStress] = useState<number | null>(null)
  const [editing, setEditing] = useState<Partial<Scenario> | null>(null)
  const [decide, setDecide] = useState<Scenario | null>(null)
  const active = stress !== null ? [STRESS_TESTS[stress]] : scenarios.filter((s) => picked.includes(s.id))
  const sim = useMemo(() => simulateScenarios(data, active, 24, t), [data, active, t])
  const journal = scenarios.filter((s) => s.decision)

  return (
    <Page title="Avenir">
      <SpaceLinks space="avenir" />
      {/* Ce que Pécule t'a fait gagner */}
      <Card className="!p-4">
        <p className="text-[13px] text-muted">Pécule t’a fait gagner</p>
        <Money value={gains.total} className="text-[30px] font-bold text-good" />
        <div className="mt-2 space-y-1.5">
          {gains.lines.map((l) => (
            <div key={l.label} className="flex items-center justify-between gap-2 text-[13.5px]">
              <span className="min-w-0 truncate text-muted">{l.label}</span>
              <span className="flex shrink-0 items-center gap-1.5"><Badge tone={l.kind === 'calculé' ? 'good' : undefined}>{l.kind}</Badge><Money value={l.value} className="font-semibold" /></span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] leading-snug text-faint">« Estimé » : argent qui ne sera pas dépensé (abonnements résiliés depuis leur arrêt, envies abandonnées). « Calculé » : intérêts de tes livrets selon la règle des quinzaines.</p>
      </Card>

      {/* Projection du patrimoine */}
      <SectionTitle>Ton patrimoine demain</SectionTitle>
      <Card className="!p-4">
        <p className="text-[13px] text-muted">Aujourd’hui : <Money value={proj.now} className="font-semibold text-[color:var(--ink)]" /></p>
        <div className="mt-3 space-y-2.5">
          {proj.points.map((p) => {
            const lo = Math.min(...proj.points.map((x) => x.low), proj.now), hi = Math.max(...proj.points.map((x) => x.high), proj.now)
            const span = Math.max(1, hi - lo)
            return (
              <div key={p.months}>
                <div className="flex justify-between text-[13px]"><span className="text-muted">Dans {p.months} mois</span><span className="font-semibold"><Money value={p.low} decimals={false} /> à <Money value={p.high} decimals={false} /></span></div>
                <div className="relative mt-1 h-2 rounded-full bg-surface-2">
                  <span className="absolute h-2 rounded-full bg-accent/60" style={{ left: `${((p.low - lo) / span) * 100}%`, width: `${Math.max(2, ((p.high - p.low) / span) * 100)}%` }} />
                </div>
              </div>
            )
          })}
        </div>
        <p className="mt-3 text-[11.5px] leading-snug text-faint">D’après ton épargne nette des {proj.trend.months || 'prochains'} {proj.trend.months ? 'derniers mois' : 'mois prévus'} ({fmt(proj.trend.avg)} par mois en moyenne) et les intérêts de tes livrets. Plus l’horizon est loin, plus la fourchette s’élargit.</p>
      </Card>

      {/* Centre de décision */}
      <SectionTitle action="Nouveau" onAction={() => setEditing({ name: '', items: [] })}>Centre de décision</SectionTitle>
      <Card className="!p-4">
        <p className="text-[13px] leading-snug text-muted">Simule un projet (achat, loyer, crédit, changement de revenus) sur 24 mois, sans toucher à tes comptes. Coche plusieurs scénarios pour les combiner.</p>
        <div className="mt-3 space-y-2">
          {scenarios.map((s) => (
            <div key={s.id} className="flex items-center gap-2">
              <button onClick={() => { setStress(null); setPicked((p) => (p.includes(s.id) ? p.filter((x) => x !== s.id) : [...p, s.id])); haptic(5) }} aria-pressed={picked.includes(s.id)}
                className={cx('press flex min-w-0 flex-1 items-center gap-2 rounded-xl px-3 py-2 text-left text-[14px] ring-1', picked.includes(s.id) ? 'bg-accent/15 ring-accent' : 'bg-surface-2 ring-line')}>
                <Icon name={picked.includes(s.id) ? 'CircleCheck' : 'Layers'} size={16} className={picked.includes(s.id) ? 'text-accent' : 'text-muted'} />
                <span className="truncate font-medium">{s.name}</span>
                {s.decision && <Badge tone="good">décidé</Badge>}
              </button>
              <button aria-label={`Modifier ${s.name}`} onClick={() => setEditing(s)} className="press grid h-9 w-9 place-items-center rounded-full bg-surface-2"><Icon name="Pencil" size={14} /></button>
            </div>
          ))}
          {scenarios.length === 0 && <p className="text-[13px] text-faint">Aucun scénario pour l’instant.</p>}
        </div>
        <p className="mt-3 text-[12.5px] font-semibold text-muted">Stress tests</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {STRESS_TESTS.map((st, i) => (
            <button key={st.name} onClick={() => { setPicked([]); setStress(stress === i ? null : i); haptic(5) }} className={cx('press rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1', stress === i ? 'bg-bad/15 text-bad ring-bad/40' : 'bg-surface-2 ring-line')}>{st.name}</button>
          ))}
        </div>

        {active.length > 0 && (
          <div className="mt-4">
            <div className="h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sim.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="month" tickFormatter={(m: string) => new Date(m + '-01T12:00:00').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })} tick={{ fontSize: 10, fill: 'var(--muted)' }} interval={5} />
                  <YAxis tick={{ fontSize: 10, fill: 'var(--muted)' }} width={44} tickFormatter={(v: number) => `${Math.round(v / 100) / 10}k`} />
                  <Tooltip formatter={(v) => fmt(Number(v))} labelFormatter={(m) => capitalize(monthName(String(m)))} />
                  <ReferenceLine y={0} stroke="var(--bad)" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey="base" name="Sans le projet" stroke="var(--muted)" strokeWidth={2} dot={false} strokeDasharray="5 4" />
                  <Line type="monotone" dataKey="scenario" name="Avec le projet" stroke="var(--accent)" strokeWidth={2.4} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Kpi label="Point le plus bas" value={sim.low.scenario} sub={capitalize(monthName(sim.low.month))} bad={sim.low.scenario < 0} />
              <Kpi label="Coût total sur 24 mois" value={sim.totalCost} />
              <Kpi label="Reste par mois avant" value={sim.monthlyBefore} />
              <Kpi label="Reste par mois après" value={sim.monthlyAfter} bad={sim.monthlyAfter < 0} />
            </div>
            <p className={cx('mt-2 rounded-xl p-3 text-[13.5px] leading-snug', sim.firstNeg ? 'bg-bad/10' : 'bg-good/10')}>
              {sim.firstNeg ? `Ton solde passerait à découvert en ${monthName(sim.firstNeg.month)} : tu tiendrais ${sim.resistance} mois.` : 'Ton solde reste positif sur les 24 mois simulés.'}
            </p>
            {stress === null && active.length === 1 && !(active[0] as Scenario).decision && (
              <Button variant="secondary" className="mt-3 w-full" icon="NotebookPen" onClick={() => setDecide(active[0] as Scenario)}>J’ai pris cette décision</Button>
            )}
            <p className="mt-2 text-[11.5px] text-faint">Base : ton épargne nette mensuelle moyenne ({fmt(sim.monthlyBefore)}). Estimation hors assurance, entretien et évolution de tes revenus.</p>
          </div>
        )}
      </Card>

      {journal.length > 0 && <>
        <SectionTitle>Journal des décisions</SectionTitle>
        <div className="space-y-2">
          {journal.map((s) => {
            const e = decisionEffect(data, s, t)
            return (
              <Card key={s.id} className="!p-3.5">
                <p className="text-[14.5px] font-semibold">{s.name}</p>
                <p className="text-[12px] text-muted">Décidé le {fmtDate(s.decision!.decidedAt.slice(0, 10), 'day')} · {s.decision!.reason}</p>
                <p className="mt-1.5 text-[13px] leading-snug">
                  Effet attendu : {fmt(s.decision!.expectedMonthly - s.decision!.baselineMonthly)} par mois.
                  {' '}{e && e.months > 0 && e.actual !== null ? `Constaté sur ${e.months} mois : ${fmt(e.vsBaseline ?? 0)} par mois par rapport à avant.` : 'Effet constaté disponible après un mois complet.'}
                </p>
              </Card>
            )
          })}
        </div>
      </>}

      {rights.length > 0 && <>
        <SectionTitle>Tes droits à vérifier</SectionTitle>
        <div className="space-y-2">
          {rights.map((r) => (
            <Card key={r.id} className="!p-3.5">
              <p className="text-[14.5px] font-semibold">{r.title}</p>
              <p className="mt-1 text-[13px] leading-snug text-muted">{r.why}</p>
              <a href={r.url} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-semibold text-accent">Vérifier sur {r.source} <Icon name="ArrowUpRight" size={13} /></a>
            </Card>
          ))}
        </div>
        <p className="mt-2 px-1 text-[11.5px] leading-snug text-faint">Pécule ne décide pas de tes droits : les règles et plafonds changent chaque année. Seuls les sites officiels font foi.</p>
      </>}

      <ScenarioSheet value={editing} onClose={() => setEditing(null)} />
      <DecisionSheet scenario={decide} baseline={sim.monthlyBefore} expected={sim.monthlyAfter} onClose={() => setDecide(null)} />
    </Page>
  )
}

function Kpi({ label, value, sub, bad }: { label: string; value: number; sub?: string; bad?: boolean }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-3">
      <p className="text-[11.5px] text-muted">{label}</p>
      <Money value={value} className={cx('text-[16px] font-bold', bad && 'text-bad')} />
      {sub && <p className="text-[11px] text-faint">{sub}</p>}
    </div>
  )
}

const START = Array.from({ length: 13 }, (_, i) => ({ value: String(i), label: i === 0 ? 'Ce mois-ci' : `Dans ${i} mois` }))

function ScenarioSheet({ value, onClose }: { value: Partial<Scenario> | null; onClose: () => void }) {
  const { upsert, remove, toast } = useStore.getState()
  const [name, setName] = useState('')
  const [items, setItems] = useState<Array<ScenarioItem & { amountStr: string; dir: 'out' | 'in' }>>([])
  const [k, setK] = useState('')
  const [confirm, node] = useConfirm()
  const key = value ? value.id ?? 'new' : ''
  if (key !== k) {
    setK(key)
    if (value) {
      setName(value.name ?? '')
      setItems((value.items ?? []).map((i) => ({ ...i, amountStr: String(Math.abs(i.amount)).replace('.', ','), dir: i.amount >= 0 ? 'in' : 'out' })))
    }
  }
  const add = (kind: ScenarioItem['kind']) => setItems([...items, { kind, label: '', amount: 0, start: 0, amountStr: '', dir: 'out' }])
  const valid = name.trim() && items.length > 0 && items.every((i) => Number.isFinite(parseAmount(i.amountStr)) && parseAmount(i.amountStr) > 0)
  const save = () => {
    if (!valid) return
    const clean: ScenarioItem[] = items.map(({ amountStr, dir, ...i }) => ({ ...i, label: i.label.trim() || (i.kind === 'once' ? 'Dépense unique' : 'Chaque mois'), amount: round2((dir === 'in' ? 1 : -1) * parseAmount(amountStr)) }))
    upsert('scenarios', { ...(value ?? {}), name: name.trim(), items: clean } as any)
    toast('Scénario enregistré'); onClose()
  }
  const set = (i: number, patch: Partial<(typeof items)[number]>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={value?.id ? 'Modifier le scénario' : 'Nouveau scénario'} full footer={
      <div className="flex gap-2">
        {value?.id && <Button variant="danger" icon="Trash2" className="w-14 !px-0" onClick={async () => { if (await confirm({ title: 'Supprimer ce scénario ?', confirm: 'Supprimer', danger: true })) { remove('scenarios', value.id!); onClose() } }}><span className="sr-only">Supprimer</span></Button>}
        <Button className="flex-1" onClick={save} disabled={!valid}>Enregistrer</Button>
      </div>}>
      {node}
      <div className="space-y-4 py-2">
        <Field label="Nom du projet"><input className="field" value={name} maxLength={50} placeholder="Ex. Leasing voiture, appartement, CDI…" onChange={(e) => setName(e.target.value)} /></Field>
        {items.map((it, i) => (
          <div key={i} className="space-y-2 rounded-2xl bg-surface-2 p-3 ring-1 ring-line">
            <div className="flex items-center justify-between"><Badge>{it.kind === 'once' ? 'Une fois' : 'Chaque mois'}</Badge><button className="text-[12px] text-faint" onClick={() => setItems(items.filter((_, j) => j !== i))}>Retirer</button></div>
            <input className="field" value={it.label} maxLength={40} placeholder={it.kind === 'once' ? 'Ex. Premier loyer' : 'Ex. Loyer mensuel'} onChange={(e) => set(i, { label: e.target.value })} />
            <Segmented value={it.dir} onChange={(v) => set(i, { dir: v })} options={[{ value: 'out', label: 'Dépense' }, { value: 'in', label: 'Rentrée' }]} />
            <div className="relative"><input className="field num pr-9" inputMode="decimal" placeholder="Montant" value={it.amountStr} onChange={(e) => set(i, { amountStr: e.target.value.replace(/[^0-9.,]/g, '') })} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span></div>
            <div className="grid grid-cols-2 gap-2">
              <select className="field" value={String(it.start)} onChange={(e) => set(i, { start: Number(e.target.value) })} aria-label="Début">{START.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              {it.kind === 'monthly' && <select className="field" value={String(it.months ?? '')} onChange={(e) => set(i, { months: e.target.value ? Number(e.target.value) : undefined })} aria-label="Durée"><option value="">Sans fin</option>{[3, 6, 12, 24, 36].map((m) => <option key={m} value={m}>{m} mois</option>)}</select>}
            </div>
          </div>
        ))}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" icon="Plus" onClick={() => add('once')}>Une fois</Button>
          <Button variant="secondary" icon="Repeat" onClick={() => add('monthly')}>Chaque mois</Button>
        </div>
        <p className="text-[12px] leading-snug text-faint">Exemple de leasing : « Premier loyer » 1 000 € une fois, puis « Loyer » 99 € chaque mois pendant 36 mois.</p>
      </div>
    </Sheet>
  )
}

function DecisionSheet({ scenario, baseline, expected, onClose }: { scenario: Scenario | null; baseline: number; expected: number; onClose: () => void }) {
  const { upsert, toast } = useStore.getState()
  const [reason, setReason] = useState('')
  return (
    <Sheet open={Boolean(scenario)} onClose={onClose} title="Noter ta décision">
      <p className="mb-3 text-[13.5px] leading-relaxed text-muted">Dans quelques mois, Pécule comparera l’effet réel à ce qui était prévu.</p>
      <Field label="Pourquoi ce choix ?"><input className="field" value={reason} maxLength={120} placeholder="Ex. trajet travail, plus fiable" onChange={(e) => setReason(e.target.value)} /></Field>
      <Button className="mt-4 w-full" icon="Check" onClick={() => {
        if (!scenario) return
        upsert('scenarios', { ...scenario, decision: { decidedAt: new Date().toISOString(), reason: reason.trim() || '—', expectedMonthly: expected, baselineMonthly: baseline } })
        toast('Décision notée dans ton journal'); setReason(''); onClose()
      }}>Enregistrer dans le journal</Button>
    </Sheet>
  )
}

export { parseAmount }
