// Lien entre un remboursement attendu (Iou) et l'opération qui l'a encaissé.
// Module sans dépendance au store : utilisé par le store (suppression / restauration) et par shared.ts.
import type { AppData, Iou, Transaction } from './types'

const norm = (s?: string) => (s ?? '').trim().toLowerCase()
const same = (a: number, b: number) => Math.abs(a - b) < 0.005

/** Le libellé d'une opération désigne-t-il cette personne ? (« Remboursement de Nathan » ou simplement « Nathan ») */
function namesPerson(t: Transaction, iou: Iou) {
  const d = norm(t.description), p = norm(iou.person)
  if (!p) return false
  return d === p || d === `remboursement de ${p}` || d === `remboursement à ${p}`
}

/** Remboursement réglé lié à cette opération : lien direct, sinon retrouvé par prénom et montant (anciennes saisies) */
export function iouSettledBy(data: AppData, tx: Transaction): Iou | undefined {
  const direct = data.ious.find((i) => !i.deleted && i.settledTxId === tx.id)
  if (direct) return direct
  if (tx.kind === 'income' && tx.reimbursesTxId) {
    const candidates = data.ious.filter((i) => !i.deleted && i.settledAt && !i.settledTxId && i.txId === tx.reimbursesTxId && i.direction === 'owed_to_me' && same(i.amount, tx.amount))
    return candidates.find((i) => namesPerson(tx, i))
  }
  if (!tx.reimbursesTxId) {
    return data.ious.find((i) => !i.deleted && i.settledAt && !i.settledTxId && !i.txId && same(i.amount, tx.amount) && namesPerson(tx, i)
      && (i.direction === 'owed_to_me' ? tx.kind === 'income' : tx.kind === 'expense'))
  }
  return undefined
}

/** Opération qui a encaissé ce remboursement (pour l'annuler) */
export function settlementTxOf(data: AppData, iou: Iou): Transaction | undefined {
  const alive = data.transactions.filter((t) => !t.deleted)
  if (iou.settledTxId) return alive.find((t) => t.id === iou.settledTxId)
  return alive
    .filter((t) => same(t.amount, iou.amount) && namesPerson(t, iou) && (iou.txId ? t.reimbursesTxId === iou.txId : !t.reimbursesTxId))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]
}
