// Interface des dépenses partagées dans l'écran d'ajout / de modification.
import { AnimatePresence, motion } from 'framer-motion'
import { useData, useStore } from '../lib/store'
import type { Transaction } from '../lib/types'
import { alive, reimbursedFor } from '../lib/finance'
import { iousForTx, settleIou, sharedPlan, splitAmounts, unsettleIou, type SharedPerson } from '../lib/shared'
import { addDays, fmt, fmtDate, round2, today } from '../lib/utils'
import { Icon } from './icons'
import { Money, Toggle, cx, haptic, useConfirm } from './ui'
import { shareReminder } from '../lib/remind'
import type { Dispatch, SetStateAction } from 'react'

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

/** Modifier une dépense partagée déjà enregistrée : noms, personnes, montant, remboursements reçus */
export function SharedManage({ tx, amount, people, setPeople }: { tx: Transaction; amount: number; people: SharedPerson[]; setPeople: Dispatch<SetStateAction<SharedPerson[]>> }) {
  const data = useData()
  const toast = useStore((s) => s.toast)
  const [confirm, confirmNode] = useConfirm()
  const mark = (key: string, patch: Partial<SharedPerson>) => setPeople((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  const ok = Number.isFinite(amount) && amount > 0
  const plan = sharedPlan(ok ? amount : tx.amount, people)
  const back = reimbursedFor(data, tx.id)
  const set = (i: number, patch: Partial<SharedPerson>) => setPeople(people.map((p, j) => (j === i ? { ...p, ...patch } : p)))
  const add = () => { if (people.length < 19) { setPeople([...people, { key: crypto.randomUUID(), name: '', settled: false, paid: 0 }]); haptic(6) } }
  const del = (i: number) => { setPeople(people.filter((_, j) => j !== i)); haptic(6) }
  const settle = (i: number) => {
    const p = people[i]
    const iou = p.iouId ? iousForTx(data, tx.id).find((x) => x.id === p.iouId) : undefined
    if (!iou) return
    const amt = plan.amounts[i]
    const who = p.name.trim() || iou.person
    settleIou(data, { ...iou, person: who, amount: amt })
    mark(p.key, { settled: true, paid: amt })
    haptic(12)
    toast(`${fmt(amt)} de ${who} : ta dépense diminue`, 'success', () => { unsettleIou(iou.id); mark(p.key, { settled: false }) })
  }
  const reopen = async (i: number) => {
    const p = people[i]
    if (!p.iouId) return
    const who = p.name.trim() || `Personne ${i + 1}`
    const ok = await confirm({ title: `Remettre ${who} en attente ?`, text: `${who} te devra de nouveau ${fmt(p.paid)}, et ce remboursement sera retiré de ton solde.`, confirm: 'Remettre en attente' })
    if (!ok) return
    unsettleIou(p.iouId)
    mark(p.key, { settled: false })
    haptic(10)
    toast(`${who} doit de nouveau ${fmt(p.paid)}`)
  }
  return (
    <div className="rounded-2xl bg-surface-2 p-3.5 ring-1 ring-line">
      <div className="flex items-center justify-between">
        <p className="text-[14px] font-semibold">Dépense partagée</p>
        <span className="text-[12px] text-muted">{plan.n} personnes, toi compris</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[var(--surface-solid)] py-1.5"><p className="text-[10.5px] text-muted">Payé</p><Money value={ok ? amount : tx.amount} className="text-[14px] font-bold" /></div>
        <div className="rounded-xl bg-[var(--surface-solid)] py-1.5"><p className="text-[10.5px] text-muted">Remboursé</p><Money value={back} className="text-[14px] font-bold text-good" /></div>
        <div className="rounded-xl bg-[var(--surface-solid)] py-1.5"><p className="text-[10.5px] text-muted">Ta part</p><Money value={plan.myShare} className="text-[14px] font-bold" /></div>
      </div>
      <div className="mt-2.5 space-y-2">
        {people.map((p, i) => (
          <div key={p.key} className="flex items-center gap-2">
            <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full text-[12px] font-bold', p.settled ? 'bg-good/15 text-good' : 'bg-bad/12 text-bad')}>
              {p.settled ? <Icon name="Check" size={14} /> : (p.name.trim().slice(0, 1).toUpperCase() || i + 1)}
            </span>
            <input className="field min-w-0 flex-1 !py-1.5 text-[14px]" value={p.name} maxLength={30} placeholder={`Prénom ${i + 1}`} aria-label={`Prénom de la personne ${i + 1}`} onChange={(e) => set(i, { name: e.target.value })} />
            <Money value={plan.amounts[i]} className={cx('w-16 shrink-0 text-right text-[13.5px] font-semibold', !p.settled && 'text-bad')} />
            {p.settled ? (
              <button type="button" onClick={() => reopen(i)} aria-label={`${p.name || 'Cette personne'} a payé. Toucher pour annuler`} className="press w-[104px] shrink-0 rounded-full py-1 text-[12px] font-medium text-good ring-1 ring-good/30">Reçu ↺</button>
            ) : (
              <div className="flex w-[104px] shrink-0 items-center justify-end gap-1">
                {p.iouId && <button type="button" aria-label={`Relancer ${p.name || 'cette personne'}`} onClick={() => { const iou = iousForTx(data, tx.id).find((x) => x.id === p.iouId); if (iou) void shareReminder({ ...iou, person: p.name.trim() || iou.person, amount: plan.amounts[i], note: tx.description || iou.note }).then((r) => r === 'copied' && toast('Message de relance copié')) }} className="press grid h-7 w-7 place-items-center rounded-full text-muted ring-1 ring-line"><Icon name="Share2" size={13} /></button>}
                {p.iouId && <button type="button" onClick={() => settle(i)} className="press rounded-full bg-good px-2 py-1 text-[12px] font-semibold text-white">Reçu</button>}
                <button type="button" aria-label={`Retirer ${p.name || 'cette personne'}`} onClick={() => del(i)} className="press grid h-7 w-7 place-items-center rounded-full text-muted ring-1 ring-line"><Icon name="X" size={13} /></button>
              </div>
            )}
          </div>
        ))}
      </div>
      {people.length < 19 && (
        <button type="button" onClick={add} className="press mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[13.5px] font-semibold text-accent border border-dashed border-line">
          <Icon name="Plus" size={15} /> Ajouter une personne
        </button>
      )}
      {confirmNode}
      <p className="mt-2 text-[11.5px] leading-snug text-faint">
        {people.some((p) => p.settled) && 'Erreur ? Touche « Reçu ↺ » pour remettre la personne en attente. '}
        {people.length === 0 ? 'Plus personne : la dépense redeviendra entièrement à ta charge.'
          : plan.pending > 0 ? `Encore ${fmt(plan.pending)} attendus. Ceux qui ont déjà payé gardent leur montant ; les autres prennent la nouvelle part.`
          : 'Tout le monde a remboursé.'}
      </p>
    </div>
  )
}

/** Revenu : le rattacher à une dépense pour la diminuer, et dire qui a remboursé */
export function ReimbursePicker({ on, setOn, value, setValue, payer, setPayer, onPayer }: {
  on: boolean; setOn: (v: boolean) => void; value?: string; setValue: (id?: string) => void
  payer?: string; setPayer?: (iouId?: string) => void; onPayer?: (name: string, amount: number) => void
}) {
  const data = useData()
  const from = addDays(today(), -90)
  const expenses = alive(data.transactions).filter((t) => t.kind === 'expense' && !t.recurringId && t.date >= from).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60)
  const cats = new Map(data.categories.map((c) => [c.id, c.name]))
  const pending = value ? iousForTx(data, value).filter((i) => !i.settledAt && i.direction === 'owed_to_me') : []
  return (
    <div className="rounded-2xl bg-surface-2 p-3.5 ring-1 ring-line">
      <Toggle checked={on} onChange={(v) => { setOn(v); if (!v) { setValue(undefined); setPayer?.(undefined) } }} label="C’est un remboursement d’une dépense" desc="Ex. un ami te rend sa part du padel" />
      {on && (
        <select className="field mt-3" value={value ?? ''} onChange={(e) => { setValue(e.target.value || undefined); setPayer?.(undefined) }} aria-label="Dépense remboursée">
          <option value="">Choisir la dépense…</option>
          {expenses.map((t) => {
            const due = iousForTx(data, t.id).filter((i) => !i.settledAt).length
            return <option key={t.id} value={t.id}>{fmtDate(t.date, 'day')} · {t.description || cats.get(t.categoryId ?? '') || 'Dépense'} · {fmt(t.amount)}{due ? ` · ${due} te doi${due > 1 ? 'vent' : 't'}` : ''}</option>
          })}
        </select>
      )}
      {on && setPayer && pending.length > 0 && (
        <div className="mt-3">
          <p className="text-[13px] font-semibold">Qui t’a remboursé ?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pending.map((i) => (
              <button key={i.id} type="button" aria-pressed={payer === i.id}
                onClick={() => { const nextOn = payer !== i.id; setPayer(nextOn ? i.id : undefined); if (nextOn) onPayer?.(i.person, i.amount); haptic(6) }}
                className={cx('press rounded-full px-3 py-1.5 text-[13.5px] font-medium ring-1', payer === i.id ? 'bg-good text-white ring-good' : 'bg-[var(--surface-solid)] ring-line')}>
                {i.person} · {fmt(i.amount)}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11.5px] text-faint">{payer ? 'Cette personne passera en « Reçu » dans la dépense. Supprimer ce remboursement l’annulera.' : 'Facultatif : choisis la personne pour la marquer comme ayant payé.'}</p>
        </div>
      )}
    </div>
  )
}
