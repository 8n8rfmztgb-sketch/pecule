// Épargne, patrimoine et décisions : intérêts par quinzaine, projections, compteur de gains,
// droits à vérifier et centre de décision. Tout est calculé sur l'appareil.

import type { Account, AppData, DateStr, Goal, Scenario, ScenarioItem } from './types'
import {
  accountBalance, activeRecurrings, alive, balancesSummary, expensesOf, goalSaved, incomeOf, monthTx, monthlyEquivalent, reservedInVaults,
  netSavings, plannedMonthlyIncome, txEffect,
} from './finance'
import { wishStats } from './copilot'
import { addDays, diffDays, fmt, monthKey, round2, shiftMonth, sum, today } from './utils'

// ------------------------------------------------------------
// Intérêts des livrets par quinzaine
// ------------------------------------------------------------

/** Livrets dont les intérêts se calculent par quinzaine (règle des livrets réglementés) */
export const QUINZAINE_TYPES = new Set(['livret_a', 'lep', 'livret'])

/** Début de la quinzaine qui contient la date (le 1er ou le 16) */
export function quinzaineStart(d: DateStr): DateStr { return d.slice(0, 8) + (Number(d.slice(8)) >= 16 ? '16' : '01') }
/** Début de la quinzaine suivante */
export function nextQuinzaine(d: DateStr): DateStr {
  if (Number(d.slice(8)) < 16) return d.slice(0, 8) + '16'
  return shiftMonth(d.slice(0, 7), 1) + '-01'
}
/** Date de valeur : un versement rapporte à partir de la quinzaine suivante ; un retrait cesse de rapporter dès le début de sa quinzaine */
export const valueDate = (d: DateStr, amount: number) => (amount > 0 ? nextQuinzaine(d) : quinzaineStart(d))

/** Taux applicable à une date, d'après l'historique (ou le taux actuel) */
export function rateAt(a: Account, d: DateStr): number {
  const hist = [...(a.rateHistory ?? [])].sort((x, y) => x.from.localeCompare(y.from))
  let r = hist.length ? hist[0].rate : a.rate ?? 0
  for (const h of hist) if (h.from <= d) r = h.rate
  return hist.length ? r : a.rate ?? 0
}

/**
 * Intérêts de l'année pour un livret : somme, sur les 24 quinzaines, du solde « en valeur » × taux / 24.
 * Les quinzaines futures supposent qu'aucun mouvement n'a lieu d'ici le 31 décembre.
 */
export function quinzaineInterest(data: AppData, a: Account, year: number, ref: DateStr = today()) {
  const start = `${year}-01-01`
  const base = accountBalance(data, a, addDays(start, -1))
  const moves = alive(data.transactions)
    .filter((t) => t.date >= start && t.date <= `${year}-12-31` && t.date <= ref)
    .map((t) => ({ date: t.date, amount: txEffect(t, a.id) }))
    .filter((m) => m.amount !== 0)
    .map((m) => ({ ...m, value: valueDate(m.date, m.amount) }))
  const quinzaines: Array<{ start: DateStr; balance: number; rate: number; interest: number; future: boolean }> = []
  for (let m = 1; m <= 12; m++) {
    for (const day of ['01', '16']) {
      const q = `${year}-${String(m).padStart(2, '0')}-${day}`
      const bal = round2(base + sum(moves.filter((x) => x.value <= q).map((x) => x.amount)))
      const rate = rateAt(a, q)
      quinzaines.push({ start: q, balance: bal, rate, interest: Math.max(0, bal) * (rate / 100) / 24, future: q > ref })
    }
  }
  // Somme exacte (sum() arrondit chaque terme au centime, trop tôt pour des intérêts de quelques centimes)
  const exact = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
  const total = round2(exact(quinzaines.map((q) => q.interest)))
  const earned = round2(exact(quinzaines.filter((q) => !q.future).map((q) => q.interest)))
  return { quinzaines, total, earned }
}

/** Conseil de calendrier pour un versement ou un retrait */
export function quinzaineTip(ref: DateStr = today()) {
  const day = Number(ref.slice(8))
  const next = nextQuinzaine(ref)
  const lastBefore = addDays(next, -1)
  return {
    deposit: day === 15 || ref === lastBefore ? 'Aujourd’hui est le meilleur jour pour verser : l’argent rapporte dès la quinzaine qui commence demain.'
      : `Pour verser, l’idéal est le ${Number(lastBefore.slice(8))} : ton argent rapportera dès le ${Number(next.slice(8)) === 1 ? '1er' : '16'}. Verser plus tôt ne rapporte rien de plus.`,
    withdraw: day === 1 || day === 16 ? 'Aujourd’hui est un bon jour pour retirer : la quinzaine qui commence est déjà perdue, autant attendre sa fin si tu peux.'
      : `Pour retirer, attends si possible le ${Number(lastBefore.slice(8))} au soir : retirer avant fait perdre les intérêts de toute la quinzaine en cours.`,
  }
}

// ------------------------------------------------------------
// Coffres virtuels
// ------------------------------------------------------------

export const isVault = (g: Goal) => Boolean(g.vault)
export const vaultAmount = (data: AppData, g: Goal) => (g.vault ? round2(Math.max(0, g.initialAmount)) : goalSaved(data, g))

// ------------------------------------------------------------
// Projection du patrimoine (fourchette)
// ------------------------------------------------------------

/** Épargne nette mensuelle observée (revenus − dépenses) sur les derniers mois complets */
export function monthlyNetTrend(data: AppData, ref: DateStr = today(), months = 6) {
  const mk = monthKey(ref)
  const rows = Array.from({ length: months }, (_, i) => shiftMonth(mk, -(i + 1))).map((m) => monthTx(data, m)).filter((t) => t.length)
  if (!rows.length) {
    const planned = plannedMonthlyIncome(data) - sum(activeRecurrings(data, 'expense').map(monthlyEquivalent)) - data.settings.otherExpensesEstimate
    return { avg: round2(planned), min: round2(planned), max: round2(planned), months: 0 }
  }
  const nets = rows.map((t) => incomeOf(t) - expensesOf(t))
  return { avg: round2(sum(nets) / nets.length), min: round2(Math.min(...nets)), max: round2(Math.max(...nets)), months: nets.length }
}

export function wealthProjection(data: AppData, ref: DateStr = today()) {
  const bal = balancesSummary(data, ref)
  const trend = monthlyNetTrend(data, ref)
  const savingsRate = alive(data.accounts).filter((a) => a.rate && !a.archived).reduce((acc, a) => acc + Math.max(0, accountBalance(data, a, ref)) * (a.rate! / 100), 0) / 12
  const spread = Math.max(Math.abs(trend.avg) * 0.35, (trend.max - trend.min) / 2)
  const points = [1, 3, 6, 12, 24].map((m) => {
    const mid = bal.netWorth + m * (trend.avg + savingsRate)
    return { months: m, low: round2(bal.netWorth + m * (trend.avg - spread + savingsRate)), mid: round2(mid), high: round2(bal.netWorth + m * (trend.avg + spread + savingsRate)) }
  })
  return { now: bal.netWorth, trend, interestMonthly: round2(savingsRate), points }
}

// ------------------------------------------------------------
// « Pécule t'a fait gagner X € »
// ------------------------------------------------------------

export function gainsCounter(data: AppData, ref: DateStr = today()) {
  const year = Number(ref.slice(0, 4))
  // Abonnements résiliés : ce qui n'a pas été prélevé depuis la résiliation (estimation)
  const cancelled = alive(data.recurrings).filter((r) => r.kind === 'expense' && !r.active && r.endDate && r.endDate <= ref)
  const subs = cancelled.map((r) => ({ name: r.name, saved: round2(monthlyEquivalent(r) * Math.min(24, Math.max(0, diffDays(r.endDate!, ref) / 30.44))) }))
  const subsTotal = round2(sum(subs.map((s) => s.saved)))
  // Envies abandonnées après réflexion
  const wishes = wishStats(data)
  // Intérêts de l'année calculés sur les livrets (rapportés, pas une économie)
  const interest = round2(sum(alive(data.accounts).filter((a) => QUINZAINE_TYPES.has(a.type) && !a.archived && (a.rate || a.rateHistory?.length)).map((a) => quinzaineInterest(data, a, year, ref).earned)))
  return {
    total: round2(subsTotal + wishes.avoided + interest),
    lines: [
      { label: 'Abonnements résiliés', value: subsTotal, kind: 'estimé' as const, detail: subs },
      { label: 'Achats évités (liste d’envies)', value: wishes.avoided, kind: 'estimé' as const },
      { label: `Intérêts de tes livrets en ${year}`, value: interest, kind: 'calculé' as const },
    ],
  }
}

// ------------------------------------------------------------
// Droits à vérifier (jamais une décision : toujours le simulateur officiel)
// ------------------------------------------------------------

export function rightsToCheck(data: AppData) {
  const income = plannedMonthlyIncome(data)
  const hasLep = alive(data.accounts).some((a) => a.type === 'lep' && !a.archived)
  const unemp = activeRecurrings(data, 'income').some((r) => r.incomeType === 'chomage')
  const out: Array<{ id: string; title: string; why: string; url: string; source: string }> = []
  if (!hasLep && income > 0) out.push({ id: 'lep', title: 'Livret d’épargne populaire (LEP)', why: 'Le LEP offre l’un des meilleurs taux des livrets sans risque, mais il est réservé aux revenus modestes, d’après le revenu fiscal de référence. Tu n’en as pas encore : vérifie ton éligibilité.', url: 'https://www.service-public.fr', source: 'service-public.fr (recherche « LEP »)' })
  if (income > 0) out.push({ id: 'simul', title: 'Toutes tes aides en une fois', why: unemp ? 'Avec une allocation chômage, certaines aides peuvent changer. Le simulateur officiel les passe toutes en revue en quelques minutes.' : 'Le simulateur officiel passe en revue les aides auxquelles tu pourrais avoir droit (logement, prime d’activité…).', url: 'https://www.mesdroitssociaux.gouv.fr', source: 'mesdroitssociaux.gouv.fr' })
  if (!unemp && income > 0) out.push({ id: 'prime', title: 'Prime d’activité', why: 'Si tu travailles avec des revenus modestes, la prime d’activité peut compléter ton salaire. La CAF propose un simulateur.', url: 'https://www.caf.fr', source: 'caf.fr' })
  return out
}

// ------------------------------------------------------------
// Centre de décision : scénarios, combinaisons et stress test
// ------------------------------------------------------------

export const STRESS_TESTS: Array<{ name: string; items: ScenarioItem[] }> = [
  { name: 'Plus aucun revenu pendant 3 mois', items: [{ kind: 'monthly', label: 'Revenus perdus', amount: 0, start: 0, months: 3 }] },
  { name: 'Grosse réparation (800 €)', items: [{ kind: 'once', label: 'Réparation', amount: -800, start: 0 }] },
  { name: 'Deux imprévus le même mois', items: [{ kind: 'once', label: 'Imprévu 1', amount: -400, start: 0 }, { kind: 'once', label: 'Imprévu 2', amount: -300, start: 0 }] },
]

/** Valeur réelle d'un élément « revenus perdus » : 0 signifie « tous les revenus » */
function itemMonthly(data: AppData, it: ScenarioItem) {
  return it.kind === 'monthly' && it.amount === 0 && it.label === 'Revenus perdus' ? -plannedMonthlyIncome(data) : it.amount
}

/** Simule le solde disponible mois par mois, avec ou sans les scénarios choisis */
export function simulateScenarios(data: AppData, scenarios: Array<Pick<Scenario, 'items' | 'name'>>, horizon = 24, ref: DateStr = today()) {
  const trend = monthlyNetTrend(data, ref)
  const start = balancesSummary(data, ref).liquid
  const items = scenarios.flatMap((s) => s.items)
  let base = start, sim = start
  let totalCost = 0
  const series: Array<{ month: string; base: number; scenario: number }> = []
  for (let m = 0; m < horizon; m++) {
    base += trend.avg
    let delta = 0
    for (const it of items) {
      const v = itemMonthly(data, it)
      if (it.kind === 'once' && it.start === m) delta += v
      if (it.kind === 'monthly' && m >= it.start && (it.months == null || m < it.start + it.months)) delta += v
    }
    totalCost += delta
    sim += trend.avg + delta
    series.push({ month: shiftMonth(monthKey(ref), m), base: round2(base), scenario: round2(sim) })
  }
  const low = series.reduce((x, p) => (p.scenario < x.scenario ? p : x), series[0])
  const firstNeg = series.find((p) => p.scenario < 0)
  // Mois tenus avant le découvert : la « résistance » financière
  const resistance = firstNeg ? series.indexOf(firstNeg) : horizon
  const monthlyAfter = round2(trend.avg + sum(items.filter((i) => i.kind === 'monthly' && i.start === 0).map((i) => itemMonthly(data, i))))
  return { series, low, firstNeg, resistance, totalCost: round2(totalCost), monthlyBefore: trend.avg, monthlyAfter, start: round2(start) }
}

/** Journal : effet constaté depuis la décision (épargne nette mensuelle moyenne avant / après) */
export function decisionEffect(data: AppData, s: Scenario, ref: DateStr = today()) {
  if (!s.decision) return null
  const from = s.decision.decidedAt.slice(0, 7)
  const months: string[] = []
  for (let m = from; m < monthKey(ref); m = shiftMonth(m, 1)) months.push(m)
  if (!months.length) return { months: 0, actual: null as number | null }
  const actual = round2(sum(months.map((m) => { const t = monthTx(data, m); return incomeOf(t) - expensesOf(t) })) / months.length)
  return { months: months.length, actual, vsBaseline: round2(actual - s.decision.baselineMonthly), expected: s.decision.expectedMonthly }
}

export const fmtMonths = (n: number) => `${n} mois`
export { fmt, netSavings, reservedInVaults }
