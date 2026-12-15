// Astuces épargne et frais : règles locales, gratuites, sans clé API.
// Aucun taux chiffré n'est affiché ici, car les taux réglementés changent :
// l'assistant renvoie vers la source officielle pour les vérifier.

import type { AppData, DateStr } from './types'
import { alive, balancesSummary, essentialMonthlySpend, monthOverview, subscriptions } from './finance'
import type { Insight } from './coach'
import { addMonths, fmt, sum, today } from './utils'

export function savingsTips(data: AppData, ref: DateStr = today()): Insight[] {
  const out: Insight[] = []
  const bal = balancesSummary(data, ref)
  const ov = monthOverview(data, ref)
  const ess = essentialMonthlySpend(data)
  const safetyTarget = ess * (data.settings.emergencyMonths || 6)
  const safetyOk = bal.safety >= safetyTarget

  if (!safetyOk) {
    out.push({ id: 'tip-safety', severity: 'info', icon: 'ShieldCheck', source: 'local', title: 'D’abord ton matelas de sécurité',
      body: `Il te manque environ ${fmt(Math.max(0, safetyTarget - bal.safety), { decimals: false })} pour couvrir ${data.settings.emergencyMonths} mois de dépenses essentielles. Garde cet argent sur un livret sans risque et disponible à tout moment (Livret A, LDDS) avant tout autre placement.`,
      action: { label: 'Mes objectifs', to: '/epargne' } })
  }

  out.push({ id: 'tip-lep', severity: 'info', icon: 'BadgeCheck', source: 'local', title: 'As-tu droit au LEP ?',
    body: 'Le Livret d’épargne populaire est réservé aux revenus modestes et rapporte en général plus que le Livret A, sans risque. L’accès dépend de ton revenu fiscal de référence : vérifie ton éligibilité et le taux du moment sur service-public.fr, puis demande-le à ta banque.' })

  if (ov.savingsTarget > 0) {
    out.push({ id: 'tip-auto', severity: 'info', icon: 'Repeat', source: 'local', title: 'Épargne en pilote automatique',
      body: `Programme un virement automatique de ${fmt(ov.savingsTarget, { decimals: false })} vers ton livret le lendemain du versement de tes revenus. Ce qu’on ne voit pas sur son compte, on ne le dépense pas.` })
  }

  // Frais bancaires repérés dans les opérations
  const from = addMonths(ref, -12)
  const fees = alive(data.transactions).filter((t) => t.kind === 'expense' && t.date >= from && (t.subcategory === 'Frais bancaires' || /frais|commission|cotisation carte|agios/i.test(t.description)))
  const feesTotal = sum(fees.map((t) => t.amount))
  out.push(feesTotal > 0
    ? { id: 'tip-fees', severity: 'warning', icon: 'Landmark', source: 'local', title: 'Frais bancaires repérés', impact: Math.round(feesTotal),
        body: `Tu as payé ${fmt(feesTotal)} de frais bancaires sur 12 mois. Une banque en ligne sans frais de tenue de compte ni de carte pourrait les supprimer. Demande aussi le remboursement des commissions d’intervention : un simple message à ton conseiller suffit souvent.`, action: { label: 'Voir', to: '/transactions' } }
    : { id: 'tip-fees', severity: 'info', icon: 'Landmark', source: 'local', title: 'Chasse aux frais',
        body: 'Classe tes frais bancaires dans « Autres › Frais bancaires » : je calculerai combien ils te coûtent par an et si changer de banque vaut le coup. Une banque en ligne est souvent gratuite pour un usage courant.' })

  const subs = subscriptions(data, ref).filter((s) => s.recurring.active)
  if (subs.length) {
    out.push({ id: 'tip-subs', severity: 'info', icon: 'Repeat', source: 'local', title: 'Tes abonnements à la loupe', impact: Math.round(sum(subs.map((s) => s.annual))),
      body: `Tes abonnements te coûtent ${fmt(sum(subs.map((s) => s.annual)), { decimals: false })} par an. Une fois par trimestre, demande-toi pour chacun : est-ce que je l’ai vraiment utilisé ce mois-ci ?`, action: { label: 'Passer en revue', to: '/abonnements' } })
  }

  out.push({ id: 'tip-long', severity: 'info', icon: 'TrendingUp', source: 'local', title: safetyOk ? 'Penser au long terme' : 'Placements : plus tard',
    body: safetyOk
      ? 'Ton matelas est constitué. Pour de l’argent dont tu n’auras pas besoin avant 5 à 8 ans, l’assurance-vie ou le PEA peuvent être étudiés. Leur valeur peut baisser : renseigne-toi bien (frais, risques) ou fais-toi conseiller.'
      : 'Assurance-vie, PEA, actions : ces placements peuvent baisser à court terme. Tant que ton épargne de sécurité et tes projets proches ne sont pas financés, reste sur des livrets sans risque.' })

  out.push({ id: 'tip-aides', severity: 'info', icon: 'HandCoins', source: 'local', title: 'Des aides oubliées ?',
    body: 'Les simulateurs d’aides de la CAF (caf.fr) et de France Travail indiquent en quelques minutes les aides auxquelles tu pourrais avoir droit. Pour un projet de création d’activité, renseigne-toi aussi sur l’ARCE et le maintien de l’ARE auprès de France Travail.' })

  return out
}
