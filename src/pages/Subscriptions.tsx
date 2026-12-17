import { SpaceLinks } from '../components/SpaceLinks'
import { useMemo, useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Recurring } from '../lib/types'
import { activeRecurrings, alive, detectRecurringCandidates, monthlyEquivalent, nextOccurrence, subscriptions } from '../lib/finance'
import { FREQUENCIES, PAYMENT_METHODS } from '../lib/defaults'
import { addMonths, fmt, fmtDate, relDay, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Button, Card, CatIcon, Empty, IconButton, Money, Page, SectionTitle, Sheet, cx } from '../components/ui'
import { RecurringForm } from '../components/RecurringForm'

export default function Subscriptions() {
  const data = useData()
  const { upsert, toast } = useStore.getState()
  const [edit, setEdit] = useState<Partial<Recurring> | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const subs = useMemo(() => subscriptions(data), [data])
  const active = subs.filter((s) => s.recurring.active)
  const other = activeRecurrings(data, 'expense').filter((r) => !r.isSubscription)
  const cands = useMemo(() => detectRecurringCandidates(data), [data])
  const forgotten = active.filter((s) => s.forgotten)
  const monthly = sum(active.map((s) => s.monthly))

  return (
    <Page title="Abonnements" back right={<IconButton name="Plus" label="Ajouter" onClick={() => setEdit({ isSubscription: true, kind: 'expense', categoryId: data.categories.find((c) => c.name === 'Abonnements')?.id })} />}>
      <SpaceLinks space="depenses" />
      <div className="grid grid-cols-2 gap-3">
        <Card className="!p-3.5"><p className="text-[12px] text-muted">Par mois</p><Money value={monthly} className="text-[22px] font-bold" /></Card>
        <Card className="!p-3.5"><p className="text-[12px] text-muted">Coût annuel cumulé</p><Money value={monthly * 12} className="text-[22px] font-bold text-accent" /></Card>
      </div>

      {forgotten.length > 0 && (
        <Card className="mt-3 border-warn/30 !bg-warn/8">
          <div className="flex gap-3">
            <Icon name="TriangleAlert" size={20} className="mt-0.5 shrink-0 text-warn" />
            <div className="flex-1">
              <p className="text-[14.5px] font-semibold">Abonnements potentiellement oubliés</p>
              <p className="mt-0.5 text-[13px] text-muted">{forgotten.map((s) => s.recurring.name).join(', ')} — <b><Money value={sum(forgotten.map((f) => f.annual))} /></b> par an. Non vérifiés depuis 6 mois ou peu utilisés.</p>
            </div>
          </div>
        </Card>
      )}

      {cands.length > 0 && (
        <>
          <SectionTitle>Détectés dans tes opérations</SectionTitle>
          <Card className="!py-1.5">
            {cands.map((c, i) => (
              <div key={c.key} className={cx('flex items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
                <CatIcon icon="ScanSearch" color="var(--accent)" size={36} />
                <div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-medium">{c.label}</p><p className="text-[12px] text-muted">{fmt(c.amount)} · vu {c.months} mois de suite</p></div>
                <Button size="sm" variant="secondary" onClick={() => setEdit({ name: c.label, amount: c.amount, categoryId: c.categoryId, isSubscription: true, startDate: addMonths(c.last, 1), paymentMethod: 'carte' })}>Suivre</Button>
              </div>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>Mes abonnements</SectionTitle>
      {subs.length === 0 ? <Empty icon="Repeat" title="Aucun abonnement" text="Ajoute Netflix, Spotify, salle de sport… pour connaître leur vrai coût annuel." action="Ajouter" onAction={() => setEdit({ isSubscription: true })} /> : (
        <div className="space-y-2.5">
          {subs.map((s, i) => {
            const cat = data.categories.find((c) => c.id === s.recurring.categoryId)
            return (
              <Card key={s.recurring.id} delay={i * 0.03} onClick={() => setDetail(s.recurring.id)} className={cx('!p-3.5', !s.recurring.active && 'opacity-55')}>
                <div className="flex items-center gap-3">
                  <CatIcon icon={s.recurring.icon ?? cat?.icon} color={s.recurring.color ?? cat?.color} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><p className="truncate text-[15px] font-semibold">{s.recurring.name}</p>{s.forgotten && <Badge tone="warn">À vérifier</Badge>}{!s.recurring.active && <Badge>Résilié</Badge>}</div>
                    <p className="text-[12.5px] text-muted">{s.next && s.recurring.active ? `${relDay(s.next)} · ` : ''}{FREQUENCIES[s.recurring.frequency]} · {PAYMENT_METHODS[s.recurring.paymentMethod ?? 'autre']}</p>
                  </div>
                  <div className="text-right"><Money value={s.recurring.amount} className="block text-[15px] font-bold" /><span className="text-[11.5px] text-muted"><Money value={s.annual} decimals={false} />/an</span></div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <SectionTitle>Autres prélèvements récurrents</SectionTitle>
      <Card className="!py-1.5">
        {other.length === 0 && <p className="py-3 text-[14px] text-muted">Aucun.</p>}
        {other.map((r, i) => {
          const cat = data.categories.find((c) => c.id === r.categoryId)
          const n = nextOccurrence(r)
          return (
            <div key={r.id} onClick={() => setEdit(r)} className={cx('press flex cursor-pointer items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
              <CatIcon icon={r.icon ?? cat?.icon} color={r.color ?? cat?.color} size={36} />
              <div className="min-w-0 flex-1"><p className="truncate text-[14.5px] font-medium">{r.name}</p><p className="text-[12px] text-muted">{n ? relDay(n) : '—'} · {FREQUENCIES[r.frequency]}</p></div>
              <Money value={monthlyEquivalent(r)} className="text-[14px] font-semibold" />
            </div>
          )
        })}
        <button onClick={() => setEdit({ isSubscription: false })} className="flex w-full items-center gap-2 border-t border-line py-3 text-[14px] font-semibold text-accent"><Icon name="Plus" size={16} />Ajouter un prélèvement</button>
      </Card>

      <SubDetail subs={subs} id={detail} onClose={() => setDetail(null)} onEdit={(r) => { setDetail(null); setEdit(r) }} />
      <RecurringForm value={edit} kind="expense" onClose={() => setEdit(null)} />
    </Page>
  )
}


function SubDetail({ id, onClose, onEdit, subs }: { id: string | null; onClose: () => void; onEdit: (r: Recurring) => void; subs: ReturnType<typeof subscriptions> }) {
    const { upsert, toast } = useStore.getState()
    const s = subs.find((x) => x.recurring.id === id)
    const [letter, setLetter] = useState(false)
    const firstName = useData().settings.firstName ?? ''
    if (letter && s) return <LetterSheet name={s.recurring.name} firstName={firstName} onClose={() => setLetter(false)} />
    return (
      <Sheet open={Boolean(s)} onClose={onClose} title={s?.recurring.name}>
        {s && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              <Box label="Prix" value={<Money value={s.recurring.amount} />} />
              <Box label="Par an" value={<Money value={s.annual} decimals={false} />} />
              <Box label="Déjà payé" value={<Money value={s.totalPaid} decimals={false} />} />
            </div>
            <div className="space-y-1.5 rounded-2xl bg-surface-2 p-3.5 text-[14px]">
              <Line l="Prochain prélèvement" v={s.next && s.recurring.active ? fmtDate(s.next, 'long') : '—'} />
              <Line l="Fréquence" v={FREQUENCIES[s.recurring.frequency]} />
              <Line l="Moyen de paiement" v={PAYMENT_METHODS[s.recurring.paymentMethod ?? 'autre']} />
              <Line l="Rappel" v={`${s.recurring.remindDaysBefore ?? 2} jour(s) avant`} />
              <Line l="Dernière vérification" v={s.recurring.lastReviewedAt ? fmtDate(s.recurring.lastReviewedAt) : 'jamais'} />
            </div>
            {s.history.length > 0 && (
              <div>
                <p className="mb-1 px-1 text-[13px] font-semibold text-muted">Historique</p>
                {s.history.slice(0, 12).map((h) => <div key={h.id} className="flex justify-between border-b border-line py-2 text-[14px]"><span>{fmtDate(h.date)}</span><Money value={-h.amount} /></div>)}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 pb-3">
              <Button variant="secondary" icon="BadgeCheck" onClick={() => { upsert('recurrings', { ...s.recurring, lastReviewedAt: today(), usage: s.recurring.usage === 'rarement' ? 'parfois' : s.recurring.usage }); toast('Merci, abonnement vérifié') }}>Je l’utilise</Button>
              {s.recurring.active
                ? <Button variant="danger" icon="X" onClick={() => { upsert('recurrings', { ...s.recurring, active: false, endDate: today() }); toast(`Résilié : ${fmt(s.annual)} économisés par an 🎉`); onClose() }}>Résilié</Button>
                : <Button variant="secondary" icon="RotateCcw" onClick={() => upsert('recurrings', { ...s.recurring, active: true, endDate: undefined })}>Réactiver</Button>}
              {s.recurring.active && <Button variant="secondary" icon="FileText" className="col-span-2" onClick={() => setLetter(true)}>Lettre de résiliation prête</Button>}
              <Button variant="secondary" icon="Pencil" className="col-span-2" onClick={() => onEdit(s.recurring)}>Modifier</Button>
            </div>
          </div>
        )}
      </Sheet>
    )
  }

/** Lettre de résiliation à compléter, copier ou envoyer */
function LetterSheet({ name, firstName, onClose }: { name: string; firstName: string; onClose: () => void }) {
  const toast = useStore((st) => st.toast)
  const text = `Objet : demande de résiliation de mon abonnement ${name}

Madame, Monsieur,

Je vous demande de bien vouloir résilier mon abonnement ${name}, souscrit au nom de ${firstName || '[ton nom]'} (identifiant client ou adresse e-mail : [à compléter]).

Merci de m’indiquer la date effective de la résiliation et de cesser tout prélèvement à partir de cette date. Je vous remercie de m’adresser une confirmation écrite.

Bien cordialement,
${firstName || '[ton nom]'}
Le ${new Date().toLocaleDateString('fr-FR')}`
  const share = async () => {
    try { if (navigator.share) { await navigator.share({ text }); return } } catch { return }
    try { await navigator.clipboard.writeText(text); toast('Lettre copiée') } catch { /* */ }
  }
  return (
    <Sheet open onClose={onClose} title="Lettre de résiliation">
      <p className="mb-3 text-[13px] leading-relaxed text-muted">Complète les crochets, puis envoie-la par l’espace client, par e-mail ou par courrier. Beaucoup de services souscrits en ligne permettent aussi de résilier directement depuis ton compte.</p>
      <pre className="whitespace-pre-wrap rounded-2xl bg-surface-2 p-3.5 font-sans text-[13.5px] leading-relaxed ring-1 ring-line">{text}</pre>
      <div className="mt-3 grid grid-cols-2 gap-2 pb-2">
        <Button variant="secondary" onClick={onClose}>Retour</Button>
        <Button icon="Share2" onClick={share}>Envoyer / copier</Button>
      </div>
    </Sheet>
  )
}

function Box({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-2xl bg-surface-2 p-2.5"><p className="text-[11px] text-muted">{label}</p><p className="num text-[15px] font-bold">{value}</p></div>
}
function Line({ l, v }: { l: string; v: string }) {
  return <div className="flex justify-between gap-3"><span className="text-muted">{l}</span><span className="text-right font-medium">{v}</span></div>
}

export { alive }
