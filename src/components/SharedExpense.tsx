// Interface des dépenses partagées dans l'écran d'ajout / de modification.
import { AnimatePresence, motion } from 'framer-motion'
import { useData, useStore } from '../lib/store'
import type { Transaction } from '../lib/types'
import { alive, reimbursedFor } from '../lib/finance'
import { iousForTx, settleIou, splitAmounts } from '../lib/shared'
import { addDays, fmt, fmtDate, round2, today } from '../lib/utils'
import { Icon } from './icons'
import { Money, Toggle, cx, haptic } from './ui'

export function SharedEditor({ amount, on, setOn, participants, setParticipants, names, setNames }: {
  amount: number; on: boolean; setOn: (v: boolean) => void; participants: number; setParticipants: (n: number) => void; names: string[]; setNames: (n: string[]) => void
}) {
  const ok = Number.isFinite(amount) && amount > 0
  const split = ok ? splitAmounts(amount, participants) : null
  return (
    <div className="rounded-2xl bg-surface-2 p-3.5 ring-1 ring-line">
      <Toggle checked={on} onChange={(v) => { setOn(v); haptic(6) }} label="Dépense partagée" desc="Tu avances, les autres te remboursent" />
      <AnimatePresence initial={false}>
        {on && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-3 flex items-center justify-between">
              <span className="text-[14px]">Nombre de personnes <span className="text-muted">(toi compris)</span></span>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Moins" onClick={() => setParticipants(Math.max(2, participants - 1))} className="press grid h-9 w-9 place-items-center rounded-full bg-[var(--surface-solid)] ring-1 ring-line"><Icon name="Minus" size={16} /></button>
                <span className="num w-6 text-center text-[17px] font-bold">{participants}</span>
                <button type="button" aria-label="Plus" onClick={() => setParticipants(Math.min(20, participants + 1))} className="press grid h-9 w-9 place-items-center rounded-full bg-[var(--surface-solid)] ring-1 ring-line"><Icon name="Plus" size={16} /></button>
              </div>
            </div>
            {split && (
              <p className="mt-2 rounded-xl bg-good/10 px-3 py-2 text-[13px]">
                Ta part : <b>{fmt(split.myShare)}</b> · {participants - 1} personne{participants > 2 ? 's' : ''} te doi{participants > 2 ? 'vent' : 't'} <b>{fmt(split.each)}</b>{participants > 2 ? ' chacune' : ''}
              </p>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {Array.from({ length: participants - 1 }).map((_, i) => (
                <input key={i} className="field !py-2 text-[14px]" placeholder={`Prénom ${i + 1} (facultatif)`} value={names[i] ?? ''} maxLength={30}
                  onChange={(e) => { const n = [...names]; n[i] = e.target.value; setNames(n) }} />
              ))}
            </div>
            <p className="mt-2 text-[11.5px] leading-snug text-faint">Leurs remboursements diminueront cette dépense (et ton budget) au lieu de compter comme des revenus.</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Suivi d'une dépense partagée déjà enregistrée */
export function SharedStatus({ tx }: { tx: Transaction }) {
  const data = useData()
  const toast = useStore((s) => s.toast)
  const ious = iousForTx(data, tx.id)
  const back = reimbursedFor(data, tx.id)
  const pending = ious.filter((i) => !i.settledAt)
  if (!ious.length && !back) return null
  return (
    <div className="rounded-2xl bg-surface-2 p-3.5 ring-1 ring-line">
      <p className="text-[14px] font-semibold">Dépense partagée</p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[var(--surface-solid)] py-1.5"><p className="text-[10.5px] text-muted">Payé</p><Money value={tx.amount} className="text-[14px] font-bold" /></div>
        <div className="rounded-xl bg-[var(--surface-solid)] py-1.5"><p className="text-[10.5px] text-muted">Remboursé</p><Money value={back} className="text-[14px] font-bold text-good" /></div>
        <div className="rounded-xl bg-[var(--surface-solid)] py-1.5"><p className="text-[10.5px] text-muted">Ta part</p><Money value={round2(tx.amount - back)} className="text-[14px] font-bold" /></div>
      </div>
      <div className="mt-2.5 space-y-1.5">
        {ious.map((i) => (
          <div key={i.id} className="flex items-center gap-2.5 text-[13.5px]">
            <span className={cx('grid h-7 w-7 place-items-center rounded-full text-[12px] font-bold', i.settledAt ? 'bg-good/15 text-good' : 'bg-warn/15 text-warn')}>{i.settledAt ? <Icon name="Check" size={14} /> : i.person.slice(0, 1).toUpperCase()}</span>
            <span className="flex-1">{i.person}</span>
            <Money value={i.amount} className="font-semibold" />
            {i.settledAt ? <span className="w-16 text-right text-[12px] text-good">Reçu</span> : (
              <button type="button" onClick={() => { settleIou(data, i); haptic(12); toast(`${fmt(i.amount)} de ${i.person} : ta dépense diminue`) }} className="press w-16 rounded-full bg-good px-2 py-1 text-[12px] font-semibold text-white">Reçu</button>
            )}
          </div>
        ))}
      </div>
      {pending.length > 0 && <p className="mt-2 text-[11.5px] text-faint">Encore {fmt(pending.reduce((a, i) => a + i.amount, 0))} attendus.</p>}
    </div>
  )
}

/** Revenu : le rattacher à une dépense pour la diminuer */
export function ReimbursePicker({ on, setOn, value, setValue }: { on: boolean; setOn: (v: boolean) => void; value?: string; setValue: (id?: string) => void }) {
  const data = useData()
  const from = addDays(today(), -90)
  const expenses = alive(data.transactions).filter((t) => t.kind === 'expense' && !t.recurringId && t.date >= from).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60)
  const cats = new Map(data.categories.map((c) => [c.id, c.name]))
  return (
    <div className="rounded-2xl bg-surface-2 p-3.5 ring-1 ring-line">
      <Toggle checked={on} onChange={(v) => { setOn(v); if (!v) setValue(undefined) }} label="C’est un remboursement d’une dépense" desc="Ex. un ami te rend sa part du padel" />
      {on && (
        <select className="field mt-3" value={value ?? ''} onChange={(e) => setValue(e.target.value || undefined)} aria-label="Dépense remboursée">
          <option value="">Choisir la dépense…</option>
          {expenses.map((t) => <option key={t.id} value={t.id}>{fmtDate(t.date, 'day')} · {t.description || cats.get(t.categoryId ?? '') || 'Dépense'} · {fmt(t.amount)}</option>)}
        </select>
      )}
    </div>
  )
}
