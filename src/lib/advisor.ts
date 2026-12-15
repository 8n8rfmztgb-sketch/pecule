// Conseiller de virement : au moment d'épargner, vérifie s'il existe un meilleur
// support parmi TES comptes (taux saisis, plafonds, LEP). Calcul local, sans API.
import type { AppData } from './types'
import { accountBalance, alive, isSavings } from './finance'
import { fmt, round2 } from './utils'

export interface TransferAdvice {
  tone: 'tip' | 'warn'
  title: string
  body: string
  suggestAccountId?: string
  suggestLabel?: string
  /** gain annuel estimé, si les deux taux sont connus */
  gain?: number
}

export function transferAdvice(data: AppData, toAccountId: string, amount: number): TransferAdvice | null {
  const accs = alive(data.accounts).filter((a) => !a.archived)
  const dest = accs.find((a) => a.id === toAccountId)
  if (!dest || !isSavings(dest) || dest.type === 'placement') return null
  const amt = Number.isFinite(amount) && amount > 0 ? amount : 0
  const destBal = accountBalance(data, dest)
  const room = (a: typeof dest) => (a.ceiling ? round2(a.ceiling - accountBalance(data, a)) : Infinity)

  // Meilleur livret disponible (taux connu supérieur, ou LEP), avec de la place
  const better = accs
    .filter((a) => a.id !== dest.id && isSavings(a) && a.type !== 'placement' && room(a) > 0)
    .map((a) => ({ a, score: a.rate !== undefined && dest.rate !== undefined ? a.rate - dest.rate : a.type === 'lep' && dest.type !== 'lep' ? 0.5 : -1 }))
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)[0]

  if (better) {
    const r = room(better.a)
    const canPut = amt ? Math.min(amt, r) : r
    const gain = better.a.rate !== undefined && dest.rate !== undefined && amt ? round2((Math.min(amt, r) * (better.a.rate - dest.rate)) / 100) : undefined
    const why = better.a.rate !== undefined && dest.rate !== undefined
      ? `il rapporte ${String(better.a.rate).replace('.', ',')} % contre ${String(dest.rate).replace('.', ',')} %`
      : 'le LEP rapporte en général plus que les autres livrets réglementés'
    return {
      tone: 'tip',
      title: `Mets-le plutôt sur ton ${better.a.name}`,
      body: `Ton ${better.a.name} n’est pas plein${Number.isFinite(r) ? ` (encore ${fmt(r, { decimals: false })} de place)` : ''} et ${why}.${gain ? ` Sur ${fmt(Math.min(amt, r), { decimals: false })}, c’est environ ${fmt(gain)} d’intérêts en plus par an.` : ''}${amt && Number.isFinite(r) && amt > r ? ` Verse ${fmt(canPut, { decimals: false })} dessus et le reste sur ton ${dest.name}.` : ''}`,
      suggestAccountId: better.a.id,
      suggestLabel: `Mettre sur ${better.a.name}`,
      gain,
    }
  }

  // Plafond dépassé
  if (dest.ceiling && amt && destBal + amt > dest.ceiling) {
    const over = round2(destBal + amt - dest.ceiling)
    const alt = accs.find((a) => a.id !== dest.id && isSavings(a) && a.type !== 'placement' && room(a) >= over)
    return {
      tone: 'warn',
      title: `${dest.name} bientôt plein`,
      body: `Avec ce virement, tu dépasserais le plafond de ${fmt(dest.ceiling, { decimals: false })} de ${fmt(over)} : la banque refusera l’excédent.${alt ? ` Mets plutôt ${fmt(over)} sur ton ${alt.name}.` : ' Ouvre un autre livret (LDDS par exemple) pour le surplus.'}`,
      suggestAccountId: alt?.id,
      suggestLabel: alt ? `Mettre sur ${alt.name}` : undefined,
    }
  }

  // Pas de LEP enregistré : simple piste, sans insister
  if (dest.type === 'livret_a' && !accs.some((a) => a.type === 'lep')) {
    return { tone: 'tip', title: 'Et le LEP ?', body: 'Si tes revenus te permettent d’y avoir droit, le LEP rapporte en général plus que le Livret A, sans risque. Vérifie ton éligibilité sur service-public.fr ; si tu en ouvres un, ajoute-le dans Comptes et je te dirai quand l’alimenter en priorité.' }
  }
  return null
}
