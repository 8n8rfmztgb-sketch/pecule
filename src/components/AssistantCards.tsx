// Cartes de l'espace assistant : briefing du jour, ressenti sur les achats, dépenses annuelles à préparer.

import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { annualProvisions, dailyBriefing, satisfactionCandidates } from '../lib/copilot'
import { netExpense } from '../lib/finance'
import { fmt, fmtDate, today } from '../lib/utils'
import type { Transaction } from '../lib/types'
import { CalcSheet } from './Copilot'
import { Icon } from './icons'
import { Card, Money, SectionTitle, haptic } from './ui'

const KIND_ICON: Record<string, { icon: string; color: string }> = {
  today: { icon: 'Wallet', color: 'var(--accent)' },
  next: { icon: 'CalendarClock', color: 'var(--warn)' },
  risk: { icon: 'TriangleAlert', color: 'var(--bad)' },
  good: { icon: 'TrendingDown', color: 'var(--good)' },
  wish: { icon: 'Star', color: '#fbbf24' },
}

export function BriefingCard() {
  const data = useData()
  const nav = useNavigate()
  const b = useMemo(() => dailyBriefing(data, today()), [data])
  const [calc, setCalc] = useState(false)
  return (
    <>
      <SectionTitle>Ton briefing du jour</SectionTitle>
      <Card className="space-y-2.5 !p-4">
        {b.lines.map((l, i) => {
          const k = KIND_ICON[l.kind]
          const onClick = l.kind === 'today' ? () => setCalc(true) : l.kind === 'risk' ? () => nav('/') : l.kind === 'wish' ? () => nav('/envies') : l.kind === 'next' ? () => nav('/calendrier') : undefined
          return (
            <button key={i} onClick={onClick} className="press flex w-full gap-2.5 text-left text-[14px] leading-snug">
              <span className="mt-0.5 shrink-0" style={{ color: k.color }}><Icon name={k.icon} size={17} /></span>
              <span className="flex-1">{l.text}</span>
              {onClick && <Icon name="ChevronRight" size={15} className="mt-0.5 shrink-0 text-faint" />}
            </button>
          )
        })}
      </Card>
      <CalcSheet open={calc} onClose={() => setCalc(false)} title="Disponible aujourd’hui" lines={b.allowance.lines} />
    </>
  )
}

export function SatisfactionCard() {
  const data = useData()
  const { upsert } = useStore.getState()
  const list = useMemo(() => satisfactionCandidates(data, today()), [data])
  if (!list.length) return null
  const rate = (t: Transaction, v: 'top' | 'bof' | 'regret') => { upsert('transactions', { ...t, satisfaction: v }); haptic(8) }
  return (
    <>
      <SectionTitle>Content de ces achats ?</SectionTitle>
      <Card className="space-y-3 !p-4">
        <p className="text-[12.5px] leading-snug text-muted">Quelques jours après, comment tu les trouves ? Aucune mauvaise réponse : ça aide à savoir où ton argent te rend vraiment service.</p>
        {list.map((t) => (
          <div key={t.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{t.description || 'Achat'}</p>
              <p className="text-[12px] text-muted">{fmtDate(t.date, 'day')} · {fmt(netExpense(data, t))}</p>
            </div>
            {([['top', 'ThumbsUp', 'Utile', 'var(--good)'], ['bof', 'Meh', 'Bof', 'var(--warn)'], ['regret', 'ThumbsDown', 'Regretté', 'var(--bad)']] as const).map(([v, icon, label, color]) => (
              <button key={v} onClick={() => rate(t, v)} aria-label={label} className="press grid h-9 w-9 place-items-center rounded-full bg-surface-2 ring-1 ring-line" style={{ color }}><Icon name={icon} size={16} /></button>
            ))}
          </div>
        ))}
      </Card>
    </>
  )
}

export function AnnualCard() {
  const data = useData()
  const nav = useNavigate()
  const a = useMemo(() => annualProvisions(data, today()), [data])
  if (!a.items.length) return null
  return (
    <>
      <SectionTitle action="Gérer" onAction={() => nav('/abonnements')}>Dépenses annuelles à préparer</SectionTitle>
      <Card className="!p-4">
        <p className="text-[13px] text-muted">À mettre de côté ce mois-ci pour ne pas être pris de court :</p>
        <Money value={a.monthly} className="text-[24px] font-bold" />
        <div className="mt-2 space-y-1.5">
          {a.items.slice(0, 5).map((i) => (
            <div key={i.recurring.id} className="flex items-center justify-between text-[13.5px]">
              <span className="min-w-0 truncate text-muted">{i.recurring.name} · {fmt(i.amount)} le {fmtDate(i.next, 'day')}</span>
              <span className="shrink-0 font-semibold">{fmt(i.monthly)} / mois</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}

export function AssistantShortcuts() {
  const nav = useNavigate()
  const items: Array<[string, string, string, string]> = [
    ['Star', 'Liste d’envies', 'Réfléchir avant d’acheter', '/envies'],
    ['FileText', 'Bilans', 'Semaine et mois, chiffres à l’appui', '/bilans'],
    ['Rocket', 'Mon avenir', 'Décider, simuler, tes gains', '/avenir'],
    ['Scale', 'Mes droits', 'LEP, aides : à vérifier', '/avenir'],
  ]
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      {items.map(([icon, title, sub, to]) => (
        <Card key={to} onClick={() => nav(to)} className="!p-3.5">
          <Icon name={icon} size={18} className="text-accent" />
          <p className="mt-1.5 text-[14px] font-semibold">{title}</p>
          <p className="text-[12px] leading-snug text-muted">{sub}</p>
        </Card>
      ))}
    </div>
  )
}
