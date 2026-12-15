// Catalogue des produits d'épargne proposés dans la liste à cocher.
// Aucun taux n'est inscrit ici (ils changent) : l'utilisateur le renseigne ou le vérifie.
import type { AccountType } from './types'

export interface SavingsProduct {
  id: string
  name: string
  family: 'reglemente' | 'logement' | 'bancaire' | 'long' | 'autre'
  type: AccountType
  icon: string
  color: string
  risk: 'aucun' | 'faible' | 'élevé'
  liquidity: string
  note: string
}

export const FAMILIES: Record<SavingsProduct['family'], string> = {
  reglemente: 'Livrets réglementés · sans risque, disponibles',
  logement: 'Épargne logement',
  bancaire: 'Épargne bancaire',
  long: 'Long terme · le capital peut baisser',
  autre: 'Autres',
}

export const SAVINGS_PRODUCTS: SavingsProduct[] = [
  { id: 'livret_a', name: 'Livret A', family: 'reglemente', type: 'livret_a', icon: 'PiggyBank', color: '#34d399', risk: 'aucun', liquidity: 'Disponible à tout moment', note: 'Taux fixé par l’État, intérêts non imposés. Idéal pour l’épargne de précaution.' },
  { id: 'ldds', name: 'LDDS', family: 'reglemente', type: 'livret', icon: 'PiggyBank', color: '#2dd4bf', risk: 'aucun', liquidity: 'Disponible à tout moment', note: 'Même taux que le Livret A, utile quand celui-ci est plein.' },
  { id: 'lep', name: 'LEP', family: 'reglemente', type: 'lep', icon: 'BadgeCheck', color: '#22c55e', risk: 'aucun', liquidity: 'Disponible à tout moment', note: 'Réservé aux revenus modestes ; rapporte en général plus que le Livret A. Vérifie ton éligibilité sur service-public.fr.' },
  { id: 'livret_jeune', name: 'Livret Jeune', family: 'reglemente', type: 'livret', icon: 'Sparkles', color: '#38bdf8', risk: 'aucun', liquidity: 'Disponible à tout moment', note: 'Réservé aux jeunes jusqu’à 25 ans environ, selon les conditions de la banque : à vérifier.' },
  { id: 'cel', name: 'CEL (compte épargne logement)', family: 'logement', type: 'livret', icon: 'House', color: '#a78bfa', risk: 'aucun', liquidity: 'Disponible', note: 'Épargne disponible pouvant ouvrir droit à un prêt immobilier.' },
  { id: 'pel', name: 'PEL (plan épargne logement)', family: 'logement', type: 'placement', icon: 'House', color: '#8b5cf6', risk: 'aucun', liquidity: 'Bloqué (un retrait ferme le plan)', note: 'Versements réguliers obligatoires, taux fixé à l’ouverture.' },
  { id: 'livret_bancaire', name: 'Livret bancaire', family: 'bancaire', type: 'livret', icon: 'Landmark', color: '#60a5fa', risk: 'aucun', liquidity: 'Disponible', note: 'Taux libre fixé par la banque, intérêts imposables.' },
  { id: 'cat', name: 'Compte à terme', family: 'bancaire', type: 'placement', icon: 'Clock', color: '#94a3b8', risk: 'aucun', liquidity: 'Bloqué jusqu’à l’échéance', note: 'Taux garanti contre un blocage de l’argent pendant une durée choisie.' },
  { id: 'assurance_vie', name: 'Assurance-vie', family: 'long', type: 'placement', icon: 'ShieldCheck', color: '#f59e0b', risk: 'faible', liquidity: 'Disponible, idéal à 8 ans et plus', note: 'Fonds euros (capital garanti) ou unités de compte (risque de perte). Attention aux frais.' },
  { id: 'pea', name: 'PEA', family: 'long', type: 'placement', icon: 'TrendingUp', color: '#f97362', risk: 'élevé', liquidity: 'Retrait avant 5 ans : clôture', note: 'Actions européennes, fiscalité avantageuse après 5 ans. Le capital peut baisser.' },
  { id: 'per', name: 'PER', family: 'long', type: 'placement', icon: 'Hourglass', color: '#fb923c', risk: 'faible', liquidity: 'Bloqué jusqu’à la retraite (sauf cas prévus)', note: 'Épargne retraite, versements déductibles des impôts selon ta situation.' },
  { id: 'cto', name: 'Compte-titres', family: 'long', type: 'placement', icon: 'BarChart3', color: '#e879f9', risk: 'élevé', liquidity: 'Disponible', note: 'Tous types de titres, sans avantage fiscal. Le capital peut baisser.' },
  { id: 'crypto', name: 'Crypto-actifs', family: 'autre', type: 'placement', icon: 'Coins', color: '#facc15', risk: 'élevé', liquidity: 'Variable', note: 'Très volatil : à réserver à de l’argent dont tu peux te passer.' },
  { id: 'cagnotte', name: 'Cagnotte espèces', family: 'autre', type: 'especes', icon: 'Banknote', color: '#fbbf24', risk: 'aucun', liquidity: 'Disponible', note: 'Argent mis de côté en liquide.' },
]

export const isLongTerm = (productId?: string) => SAVINGS_PRODUCTS.find((p) => p.id === productId)?.family === 'long'
