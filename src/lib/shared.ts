// Dépenses partagées : répartition, remboursements attendus et encaissés.
import type { AppData, Iou, Transaction } from './types'
import { alive } from './finance'
import { useStore } from './store'
import { round2, today } from './utils'

/** Partage équitable : ta part + la part de chacun des autres (centimes ajustés sur le dernier) */
export function splitAmounts(amount: number, participants: number) {
  const n = Math.max(2, Math.round(participants))
  const share = Math.floor((amount / n) * 100) / 100
  const others = Array.from({ length: n - 1 }, () => share)
  const myShare = round2(amount - share * (n - 1))
  return { myShare, others, each: share }
}

export const iousForTx = (data: AppData, txId: string) => alive(data.ious).filter((i) => i.txId === txId)

/** Crée les remboursements attendus pour une dépense partagée */
export function createSharedIous(tx: Transaction, participants: number, names: string[], label: string) {
  const { upsert } = useStore.getState()
  const { others } = splitAmounts(tx.amount, participants)
  others.forEach((amt, i) => {
    upsert('ious', { person: names[i]?.trim() || `Personne ${i + 1}`, amount: amt, direction: 'owed_to_me', date: tx.date, note: label, txId: tx.id } as any)
  })
}

/** Marque un remboursement comme reçu ; s'il est rattaché à une dépense, il la diminue (pas un revenu) */
export function settleIou(data: AppData, iou: Iou, record = true) {
  const { upsert, addTx } = useStore.getState()
  let settledTxId: string | undefined
  const expense = iou.txId ? data.transactions.find((t) => t.id === iou.txId && !t.deleted) : undefined
  const account = expense?.accountId ?? alive(data.accounts).find((a) => a.type === 'courant')?.id ?? alive(data.accounts)[0]?.id
  if (record && account) {
    if (iou.direction === 'owed_to_me') {
      settledTxId = addTx(expense
        ? { kind: 'income', amount: iou.amount, date: today(), categoryId: expense.categoryId, subcategory: expense.subcategory, accountId: account, description: `Remboursement de ${iou.person}`, paymentMethod: 'virement', reimbursesTxId: expense.id }
        : { kind: 'income', amount: iou.amount, date: today(), categoryId: 'inc-remboursement', subcategory: 'Ami / famille', accountId: account, description: `Remboursement de ${iou.person}`, paymentMethod: 'virement' })
    } else {
      settledTxId = addTx({ kind: 'expense', amount: iou.amount, date: today(), categoryId: data.categories.find((c) => c.name === 'Autres')?.id, accountId: account, description: `Remboursement à ${iou.person}`, paymentMethod: 'virement' })
    }
  }
  upsert('ious', { ...iou, settledAt: new Date().toISOString(), settledTxId })
}

/** Opération de remboursement liée à un remboursement réglé (lien direct, ou retrouvée pour les anciens) */
function settlementTx(data: AppData, iou: Iou) {
  if (iou.settledTxId) return alive(data.transactions).find((t) => t.id === iou.settledTxId)
  const label = iou.direction === 'owed_to_me' ? `Remboursement de ${iou.person}` : `Remboursement à ${iou.person}`
  return alive(data.transactions)
    .filter((t) => t.description === label && Math.abs(t.amount - iou.amount) < 0.005 && (iou.txId ? t.reimbursesTxId === iou.txId : !t.reimbursesTxId))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]
}

/** Annule un « reçu » : la personne doit de nouveau, et l'argent encaissé est retiré du solde */
export function unsettleIou(iouId: string) {
  const { data, upsert, remove } = useStore.getState()
  const iou = data?.ious.find((i) => i.id === iouId)
  if (!data || !iou?.settledAt) return
  const tx = settlementTx(data, iou)
  if (tx) remove('transactions', tx.id)
  upsert('ious', { ...iou, settledAt: undefined, settledTxId: undefined })
}

export { round2 }

/** Une personne d'une dépense partagée, telle que modifiée dans le formulaire */
export interface SharedPerson { key: string; iouId?: string; name: string; settled: boolean; paid: number }

/** Montants d'une dépense partagée modifiée : ceux qui ont déjà payé gardent leur montant, les autres prennent la nouvelle part */
export function sharedPlan(amount: number, people: SharedPerson[]) {
  const n = people.length + 1
  const each = n >= 2 && amount > 0 ? splitAmounts(amount, n).each : 0
  const amounts = people.map((p) => (p.settled ? p.paid : each))
  const others = round2(amounts.reduce((a, b) => a + b, 0))
  return { n, each, amounts, myShare: round2(amount - others), pending: round2(people.reduce((a, p, i) => a + (p.settled ? 0 : amounts[i]), 0)) }
}

/** Enregistre les changements d'une dépense partagée (noms, personnes ajoutées ou retirées, nouveau montant) */
export function saveSharedChanges(txId: string, amount: number, people: SharedPerson[], label: string, date: string) {
  const { upsert, remove, data } = useStore.getState()
  const existing = iousForTx(data!, txId)
  const plan = sharedPlan(amount, people)
  const kept = new Set(people.map((p) => p.iouId).filter(Boolean))
  for (const i of existing) if (!kept.has(i.id) && !i.settledAt) remove('ious', i.id)
  people.forEach((p, idx) => {
    const name = p.name.trim() || `Personne ${idx + 1}`
    const iou = p.iouId ? existing.find((i) => i.id === p.iouId) : undefined
    if (iou) {
      if (iou.person !== name && iou.settledAt) {
        // Renomme aussi le remboursement déjà encaissé
        const back = alive(data!.transactions).find((t) => t.reimbursesTxId === txId && t.description === `Remboursement de ${iou.person}`)
        if (back) upsert('transactions', { ...back, description: `Remboursement de ${name}` })
      }
      upsert('ious', { ...iou, person: name, amount: iou.settledAt ? iou.amount : plan.amounts[idx], note: label })
    } else {
      upsert('ious', { person: name, amount: plan.amounts[idx], direction: 'owed_to_me', date, note: label, txId } as any)
    }
  })
  return plan
}
