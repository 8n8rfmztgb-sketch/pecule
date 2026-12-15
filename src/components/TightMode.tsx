// Carte « mois serré » : budgets réduits proposés quand le solde prévu passe dans le rouge.
import { motion } from 'framer-motion'
import { useMemo } from 'react'
import { useData, useStore } from '../lib/store'
import { tightPlan } from '../lib/extras'
import { fmt, monthEnd, today } from '../lib/utils'
import { MascotHead } from './Mascot'
import { Button, CatIcon, Money } from './ui'

export function TightModeCard() {
  const data = useData()
  const tp = useMemo(() => tightPlan(data, today()), [data])
  const { upsert, toast, updateSettings } = useStore.getState()
  if (!tp.active) return null
  const running = data.challenges.some((c) => !c.deleted && !c.abandoned && c.title.startsWith('Mois serré') && c.endDate === monthEnd(today()))
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mt-3 rounded-[22px] border border-bad/30 bg-bad/10 p-4">
      <div className="flex items-start gap-3">
        <MascotHead size={46} mood="worried" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold">Mode mois serré {tp.mode === 'on' ? '(activé)' : ''}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">
            {tp.deficit > 0 ? <>Ton solde prévu manque de <b className="text-bad"><Money value={tp.deficit} /></b> en fin de mois. </> : null}
            Pour rester à flot : <b className="text-ink"><Money value={tp.perDay} /> par jour</b> maximum pendant {tp.daysLeft} jours.
          </p>
        </div>
      </div>
      <div className="mt-3 space-y-1.5">
        {tp.cuts.filter((c) => c.before > 0).map((c) => (
          <div key={c.label} className="flex items-center gap-2.5 text-[13.5px]">
            <CatIcon icon={c.icon} color={c.color} size={26} />
            <span className="flex-1">{c.label}</span>
            <span className="text-muted line-through"><Money value={c.before} decimals={false} /></span>
            <span className="font-bold"><Money value={c.after} decimals={false} /></span>
          </div>
        ))}
        {tp.otherBefore > 0 && (
          <div className="flex items-center gap-2.5 text-[13.5px]">
            <CatIcon icon="CircleEllipsis" color="var(--faint)" size={26} />
            <span className="flex-1">Autres dépenses</span>
            <span className="text-muted line-through"><Money value={tp.otherBefore} decimals={false} /></span>
            <span className="font-bold"><Money value={tp.otherAfter} decimals={false} /></span>
          </div>
        )}
      </div>
      {!tp.covered && <p className="mt-2 text-[12.5px] text-bad">Même en coupant tout, il manque de l’argent : décale une dépense ou un virement d’épargne.</p>}
      <div className="mt-3 flex gap-2">
        <Button size="sm" className="flex-1" disabled={running} onClick={() => {
          upsert('challenges', { type: 'spend_cap', title: `Mois serré : ${fmt(tp.variableAllowed, { decimals: false })} max d’ici la fin du mois`, description: 'Défi lancé par le mode mois serré.', startDate: today(), endDate: monthEnd(today()), target: Math.max(1, Math.round(tp.variableAllowed)) } as any)
          toast('Défi « mois serré » lancé, tu vas y arriver !')
        }}>{running ? 'Défi en cours' : 'Lancer le défi'}</Button>
        {tp.mode === 'on' && <Button size="sm" variant="secondary" onClick={() => updateSettings({ tightMode: 'auto' })}>Désactiver</Button>}
      </div>
    </motion.div>
  )
}

export function TightModeSelector() {
  const data = useData()
  const update = useStore((s) => s.updateSettings)
  const v = data.settings.tightMode ?? 'auto'
  const opts = [['auto', 'Automatique'], ['on', 'Activé'], ['off', 'Désactivé']] as const
  return (
    <div className="flex gap-2">
      {opts.map(([k, l]) => (
        <button key={k} onClick={() => update({ tightMode: k })} className={'press flex-1 rounded-xl py-2 text-[13px] font-semibold ring-1 ' + (v === k ? 'grad-accent text-white ring-transparent' : 'bg-surface-2 text-muted ring-line')}>{l}</button>
      ))}
    </div>
  )
}
