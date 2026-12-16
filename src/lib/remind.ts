// Relances prêtes à envoyer (partage de l'iPhone) et types d'argent à récupérer.
import type { Iou, IouKind } from './types'
import { fmt, fmtDate } from './utils'

export const IOU_KINDS: Array<{ value: IouKind; label: string; icon: string; who: string }> = [
  { value: 'personne', label: 'Une personne', icon: 'User', who: 'Prénom' },
  { value: 'colis', label: 'Colis renvoyé', icon: 'PackageOpen', who: 'Boutique' },
  { value: 'sante', label: 'Santé / mutuelle', icon: 'Stethoscope', who: 'Organisme' },
  { value: 'caution', label: 'Caution', icon: 'KeyRound', who: 'Qui la garde' },
  { value: 'garantie', label: 'Garantie / SAV', icon: 'ShieldQuestion', who: 'Boutique ou marque' },
  { value: 'commercant', label: 'Remboursement d’un commerçant', icon: 'Receipt', who: 'Commerçant' },
  { value: 'autre', label: 'Autre', icon: 'CircleEllipsis', who: 'Qui' },
]
export const iouKind = (i: Pick<Iou, 'kind'>) => IOU_KINDS.find((k) => k.value === (i.kind ?? 'personne')) ?? IOU_KINDS[0]

/** Message de relance amical et précis */
export function reminderText(i: Iou) {
  const motif = i.note ? ` pour ${i.note.toLowerCase().startsWith('padel') || i.note.length < 30 ? i.note : 'ce qu’on a partagé'}` : ''
  if ((i.kind ?? 'personne') === 'personne') return `Salut ${i.person} ! Petit rappel : tu me dois ${fmt(i.amount)}${motif} (le ${fmtDate(i.date, 'day')}). Merci 🙏`
  return `Bonjour, je n’ai pas encore reçu le remboursement de ${fmt(i.amount)}${i.note ? ` (${i.note})` : ''} attendu depuis le ${fmtDate(i.date, 'day')}. Pouvez-vous me dire où en est le dossier ? Merci.`
}

/** Ouvre le partage de l'iPhone (Messages, WhatsApp…) ; sinon copie le texte */
export async function shareReminder(i: Iou): Promise<'shared' | 'copied' | 'cancelled'> {
  const text = reminderText(i)
  try {
    if (navigator.share) { await navigator.share({ text }); return 'shared' }
  } catch { return 'cancelled' }
  try { await navigator.clipboard.writeText(text); return 'copied' } catch { return 'cancelled' }
}
