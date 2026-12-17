import { SpaceLinks } from '../components/SpaceLinks'
import { useMemo, useState } from 'react'
import { useData } from '../lib/store'
import { monthlyReport, weeklyReport } from '../lib/coach'
import { satisfactionSummary, wishStats } from '../lib/copilot'
import { monthTx } from '../lib/finance'
import { capitalize, fmt, monthKey, monthName, shiftMonth, today } from '../lib/utils'
import { Card, Money, Page, SectionTitle, Segmented } from '../components/ui'

/** Bilans de la semaine et des mois passés, avec les chiffres qui les fondent */
export default function Reports() {
  const data = useData()
  const t = today()
  const [tab, setTab] = useState<'semaine' | 'mois'>('semaine')
  const week = useMemo(() => weeklyReport(data, t), [data, t])
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => shiftMonth(monthKey(t), -i)).filter((mk, i) => i === 0 || monthTx(data, mk).length > 0).map((mk) => monthlyReport(data, mk)), [data, t])
  const sat = useMemo(() => satisfactionSummary(data, t), [data, t])
  const wish = useMemo(() => wishStats(data), [data])

  return (
    <Page title="Bilans" back>
      <SpaceLinks space="coach" />
      <Segmented value={tab} onChange={setTab} options={[{ value: 'semaine', label: 'Semaine' }, { value: 'mois', label: 'Mois' }]} />
      {tab === 'semaine' ? (
        <>
          <SectionTitle>{week.title}</SectionTitle>
          <Card className="space-y-3 !p-4">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Dépensé" value={week.expenses} />
              <Stat label="Semaine d’avant" value={week.prevExpenses} />
              <Stat label="Épargné" value={week.saved} tone={week.saved > 0 ? 'good' : undefined} />
              <div className="rounded-2xl bg-surface-2 p-3"><p className="text-[12px] text-muted">Jours sans dépense</p><p className="text-[18px] font-bold">{week.noSpend}</p></div>
            </div>
            <ul className="space-y-1 text-[13.5px] leading-snug text-muted">{week.lines.filter(Boolean).map((l, i) => <li key={i}>• {l}</li>)}</ul>
          </Card>
          <SectionTitle>Où est parti l’argent</SectionTitle>
          <Card className="!py-1">
            {week.byCat.length === 0 && <p className="py-3 text-center text-[14px] text-muted">Aucune dépense cette semaine-là.</p>}
            {week.byCat.slice(0, 8).map(([id, v]) => (
              <div key={id} className="flex justify-between border-b border-line py-2.5 text-[14px] last:border-0"><span className="text-muted">{data.categories.find((c) => c.id === id)?.name ?? 'Autre'}</span><Money value={v} /></div>
            ))}
          </Card>
        </>
      ) : (
        <div className="space-y-3">
          {months.map((m) => (
            <Card key={m.mk} className="!p-4">
              <p className="text-[15px] font-bold">{capitalize(monthName(m.mk))}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Stat label="Revenus" value={m.income} />
                <Stat label="Dépenses" value={m.expenses} />
                <Stat label="Épargné" value={m.saved} tone={m.saved > 0 ? 'good' : m.saved < 0 ? 'bad' : undefined} />
              </div>
              <ul className="mt-2 space-y-1 text-[13px] leading-snug text-muted">{m.lines.filter(Boolean).map((l, i) => <li key={i}>• {l}</li>)}</ul>
            </Card>
          ))}
        </div>
      )}
      <SectionTitle>Tes habitudes (90 jours)</SectionTitle>
      <Card className="space-y-1.5 !p-4 text-[13.5px] leading-snug">
        <p>{wish.droppedCount ? `Achats évités grâce à la liste d’envies : ${fmt(wish.avoided)} (${wish.droppedCount}).` : 'Liste d’envies : pas encore d’achat évité.'}</p>
        <p>{sat.rated ? `Achats regrettés : ${sat.regretCount} sur ${sat.rated} notés, soit ${fmt(sat.regretAmount)}.` : 'Aucun achat noté pour l’instant : l’assistant te demandera ton ressenti quelques jours après tes achats.'}</p>
      </Card>
    </Page>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-3">
      <p className="text-[12px] text-muted">{label}</p>
      <Money value={value} className={`text-[16px] font-bold ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : ''}`} />
    </div>
  )
}
