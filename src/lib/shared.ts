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
  upsert('ious', { ...iou, settledAt: new Date().toISOString() })
  if (!record) return
  const expense = iou.txId ? data.transactions.find((t) => t.id === iou.txId && !t.deleted) : undefined
  const account = expense?.accountId ?? alive(data.accounts).find((a) => a.type === 'courant')?.id ?? alive(data.accounts)[0]?.id
  if (!account) return
  if (iou.direction === 'owed_to_me') {
    addTx(expense
      ? { kind: 'income', amount: iou.amount, date: today(), categoryId: expense.categoryId, subcategory: expense.subcategory, accountId: account, description: `Remboursement de ${iou.person}`, paymentMethod: 'virement', reimbursesTxId: expense.id }
      : { kind: 'income', amount: iou.amount, date: today(), categoryId: 'inc-remboursement', subcategory: 'Ami / famille', accountId: account, description: `Remboursement de ${iou.person}`, paymentMethod: 'virement' })
  } else {
    addTx({ kind: 'expense', amount: iou.amount, date: today(), categoryId: data.categories.find((c) => c.name === 'Autres')?.id, accountId: account, description: `Remboursement à ${iou.person}`, paymentMethod: 'virement' })
  }
}

export { round2 }
