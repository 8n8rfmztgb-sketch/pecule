import { SpaceLinks } from '../components/SpaceLinks'
import { useMemo, useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Recurring } from '../lib/types'
import { alive, monthTx, monthlyEquivalent, nextOccurrence, pendingOccurrences, plannedMonthlyIncome } from '../lib/finance'
import { FREQUENCIES } from '../lib/defaults'
import { diffDays, fmtDate, monthEnd, monthKey, monthsBetween, relDay, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Button, Card, CatIcon, Empty, IconButton, Money, Page, SectionTitle, cx } from '../components/ui'
import { RecurringForm } from '../components/RecurringForm'

export default function Income() {
  const data = useData()
  const [edit, setEdit] = useState<Partial<Recurring> | null>(null)
  const t = today()
  const mk = monthKey(t)
  const recs = alive(data.recurrings).filter((r) => r.kind === 'income')
  const received = monthTx(data, mk).filter((x) => x.kind === 'income')
  const pending = useMemo(() => pendingOccurrences(data, mk + '-01', monthEnd(t), t).filter((p) => p.recurring.kind === 'income'), [data, mk, t])
  const { postOccurrence, toast } = useStore.getState()

  return (
    <Page title="Revenus" back right={<IconButton name="Plus" label="Nouveau revenu récurrent" onClick={() => setEdit({ kind: 'income', categoryId: 'inc-salaire' })} />}>
      <SpaceLinks space="depenses" />
      <div className="grid grid-cols-2 gap-3">
        <Card className="!p-3.5"><p className="text-[12px] text-muted">Reçus ce mois</p><Money value={sum(received.map((r) => r.amount))} className="text-[22px] font-bold text-good" /></Card>
        <Card className="!p-3.5"><p className="text-[12px] text-muted">Encore prévus</p><Money value={sum(pending.map((p) => p.amount))} className="text-[22px] font-bold" /></Card>
      </div>
      <p className="mt-2 px-1 text-[12px] text-faint">Un revenu prévu ne compte dans ton solde qu’une fois sa réception confirmée.</p>

      {pending.length > 0 && (
        <>
          <SectionTitle>À recevoir</SectionTitle>
          <Card className="!py-1.5">
            {pending.map((p, i) => (
              <div key={p.recurring.id + p.date} className={cx('flex items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
                <CatIcon icon="Clock" color="var(--warn)" size={36} />
                <div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-medium">{p.recurring.name}</p><p className="text-[12px] text-muted">{p.overdue ? `Prévu le ${fmtDate(p.date, 'day')} · non confirmé` : relDay(p.date, t)}</p></div>
                <Money value={p.amount} className="text-[14px] font-semibold" />
                <Button size="sm" variant={p.overdue ? 'primary' : 'secondary'} onClick={() => { postOccurrence(p.recurring, p.date); toast('Revenu confirmé') }}>Reçu</Button>
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Revenus récurrents · <Money value={plannedMonthlyIncome(data)} />/mois</SectionTitle>
      {recs.length === 0 ? <Empty icon="HandCoins" title="Aucun revenu récurrent" action="Ajouter" onAction={() => setEdit({ kind: 'income' })} /> : (
        <div className="space-y-2.5">
          {recs.map((r, i) => {
            const cat = data.categories.find((c) => c.id === r.categoryId)
            const n = nextOccurrence(r)
            const endsIn = r.endDate ? monthsBetween(t, r.endDate) : undefined
            return (
              <Card key={r.id} delay={i * 0.04} onClick={() => setEdit(r)} className={cx(!r.active && 'opacity-55')}>
                <div className="flex items-center gap-3">
                  <CatIcon icon={cat?.icon} color={cat?.color} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{r.name}</p>
                    <p className="text-[12.5px] text-muted">{FREQUENCIES[r.frequency]} · {n ? `prochain ${relDay(n, t).toLowerCase()}` : 'terminé'}</p>
                  </div>
                  <Money value={monthlyEquivalent(r)} className="text-[16px] font-bold text-good" />
                </div>
                {r.incomeType === 'chomage' && (
                  <div className={cx('mt-3 flex items-center gap-2 rounded-xl p-2.5 text-[12.5px]', r.endDate ? (endsIn! <= 3 ? 'bg-bad/10' : 'bg-warn/10') : 'bg-accent/10')}>
                    <Icon name="Hourglass" size={15} className="shrink-0" />
                    {r.endDate ? <span>Fin des droits le <b>{fmtDate(r.endDate)}</b> · dans {Math.max(0, Math.round(diffDays(t, r.endDate) / 30.4))} mois</span> : <span>Ajoute la <b>date de fin de tes droits</b> pour anticiper la baisse de revenus.</span>}
                  </div>
                )}
                {r.endDate && r.incomeType !== 'chomage' && <Badge className="mt-2">Jusqu’au {fmtDate(r.endDate)}</Badge>}
              </Card>
            )
          })}
        </div>
      )}

      <Button variant="secondary" icon="Plus" className="mt-4 w-full" onClick={() => useStore.getState().openAdd({ kind: 'income' })}>Revenu ponctuel (vente, cadeau, remboursement…)</Button>

      <SectionTitle>Reçus ce mois-ci</SectionTitle>
      <Card className="!py-1.5">
        {received.length === 0 && <p className="py-3 text-[14px] text-muted">Aucun revenu encaissé ce mois-ci.</p>}
        {received.map((x, i) => {
          const c = data.categories.find((k) => k.id === x.categoryId)
          return (
            <div key={x.id} onClick={() => useStore.getState().openAdd({ edit: x, kind: 'income' })} className={cx('press flex cursor-pointer items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
              <CatIcon icon={c?.icon} color={c?.color} size={34} />
              <div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-medium">{x.description || c?.name}</p><p className="text-[12px] text-muted">{fmtDate(x.date)}</p></div>
              <Money value={x.amount} sign className="font-semibold text-good" />
            </div>
          )
        })}
      </Card>
      <RecurringForm value={edit} kind="income" onClose={() => setEdit(null)} />
    </Page>
  )
}
