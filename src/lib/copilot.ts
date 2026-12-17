// Moteur du copilote : tout est calculé sur l'appareil, sans IA ni service payant.
// Chaque résultat garde les chiffres qui l'expliquent, pour que l'assistant puisse montrer son calcul.

import type { AppData, DateStr, Recurring, Transaction } from './types'
import {
  activeRecurrings, alive, balancesSummary, budgetsTotal, isReimbursement, monthOverview, nextOccurrence, pendingOccurrences, spendValue,
  txEffect, isLiquid, netExpense, reservedInVaults,
} from './finance'
import { timeCost } from './extras'
import { addDays, diffDays, eachDay, fmt, fmtDate, monthEnd, round2, sum, today } from './utils'

/** Date en fin de phrase : un seul point, même si le mois est abrégé (« 16 déc. ») */
const dEnd = (d: DateStr) => { const t = fmtDate(d, 'day'); return t.endsWith('.') ? t : t + '.' }

/** Une ligne de calcul affichable : « Reste pour tes dépenses du mois : 420,00 € » */
export interface CalcLine { label: string; value: number; sign?: '+' | '-' | '=' }

// ------------------------------------------------------------
// Ce que tu peux dépenser aujourd'hui
// ------------------------------------------------------------

const isVariable = (t: Transaction) => !t.deleted && !t.recurringId && (t.kind === 'expense' || isReimbursement(t))

export function spentOn(data: AppData, day: DateStr) {
  return round2(sum(data.transactions.filter((t) => isVariable(t) && t.date === day).map(spendValue)))
}

/**
 * Argent réellement disponible jusqu'au prochain revenu attendu :
 * soldes des comptes courants − argent réservé dans les coffres − prélèvements à payer avant ce revenu.
 * (Les revenus pas encore arrivés ne comptent pas : on ne dépense pas un argent qu'on n'a pas.)
 */
export function cashUntilNextIncome(data: AppData, ref: DateStr = today()) {
  const liquidIds = new Set(alive(data.accounts).filter((a) => isLiquid(a) && !a.archived).map((a) => a.id))
  const horizon = addDays(ref, 45)
  const occ = pendingOccurrences(data, addDays(ref, -40), horizon, ref).filter((p) => liquidIds.has(p.recurring.accountId))
  const nextIncome = occ.find((p) => p.recurring.kind === 'income' && p.date > ref)
  const until = nextIncome?.date ?? addDays(monthEnd(ref), 1)
  const bills = round2(sum(occ.filter((p) => p.recurring.kind === 'expense' && p.date < until).map((p) => p.amount)))
  // Opérations déjà saisies avec une date future avant ce revenu
  const future = round2(sum(alive(data.transactions).filter((t) => t.date > ref && t.date < until).map((t) => sum([...liquidIds].map((id) => txEffect(t, id))))))
  const liquid = balancesSummary(data, ref).liquid
  const reserved = reservedInVaults(data)
  const cash = round2(liquid - reserved - bills + Math.min(0, future))
  const days = Math.max(1, diffDays(ref, until))
  return { cash, liquid: round2(liquid), reserved, bills, until, nextIncome: nextIncome ? { name: nextIncome.recurring.name, date: nextIncome.date, amount: nextIncome.amount } : null, days }
}

export function todayAllowance(data: AppData, ref: DateStr = today()) {
  const ov = monthOverview(data, ref)
  const spent = spentOn(data, ref)
  // 1. Budget du mois : le reste à vivre a déjà retiré les dépenses d'aujourd'hui, on les rajoute pour partir du matin
  const morningPool = Math.max(0, ov.resteAVivre + spent - ov.savingsLeftToDo)
  const budgetPerDay = round2(morningPool / ov.daysLeft)
  // 2. Trésorerie réelle jusqu'au prochain revenu
  const c = cashUntilNextIncome(data, ref)
  const cashPerDay = round2(Math.max(0, c.cash + spent) / c.days)
  const limitedBy: 'budget' | 'cash' = cashPerDay < budgetPerDay ? 'cash' : 'budget'
  const perDay = Math.min(budgetPerDay, cashPerDay)
  const allowance = round2(perDay - spent)
  const untilTxt = c.nextIncome ? `avant ${c.nextIncome.name} (${dEnd(c.nextIncome.date)})` : `d’ici la fin du mois`
  const lines: CalcLine[] = [
    { label: 'Revenus du mois (reçus et attendus)', value: ov.income },
    { label: 'Dépenses déjà faites (hors aujourd’hui)', value: round2(ov.expensesDone - spent), sign: '-' },
    { label: 'Prélèvements encore à venir', value: ov.billsRemaining, sign: '-' },
    ...(ov.savedThisMonth > 0 ? [{ label: 'Déjà épargné ce mois-ci', value: ov.savedThisMonth, sign: '-' as const }] : []),
    ...(ov.savingsLeftToDo > 0 ? [{ label: 'Épargne prévue restant à faire', value: ov.savingsLeftToDo, sign: '-' as const }] : []),
    { label: `Budget : divisé par ${ov.daysLeft} jour${ov.daysLeft > 1 ? 's' : ''}`, value: budgetPerDay, sign: '=' },
    { label: 'Argent sur tes comptes courants', value: c.liquid },
    ...(c.reserved > 0 ? [{ label: 'Réservé dans tes coffres', value: c.reserved, sign: '-' as const }] : []),
    ...(c.bills > 0 ? [{ label: `Prélèvements ${untilTxt}`, value: c.bills, sign: '-' as const }] : []),
    { label: `Trésorerie : divisée par ${c.days} jour${c.days > 1 ? 's' : ''} ${untilTxt}`, value: cashPerDay, sign: '=' },
    { label: limitedBy === 'cash' ? 'Retenu : la trésorerie, plus prudente' : 'Retenu : le budget, plus prudent', value: perDay, sign: '=' },
    ...(spent > 0 ? [{ label: 'Déjà dépensé aujourd’hui', value: spent, sign: '-' as const }, { label: 'Reste pour aujourd’hui', value: allowance, sign: '=' as const }] : []),
  ]
  return { allowance, perDay, budgetPerDay, cashPerDay, limitedBy, cash: c, spent, over: allowance < 0, lines }
}

// ------------------------------------------------------------
// Projection du solde disponible jour par jour (60 jours par défaut)
// ------------------------------------------------------------

/** Dépense variable moyenne par jour, d'après les 90 derniers jours (ou les budgets s'il y a trop peu d'historique) */
export function variableDailyRate(data: AppData, ref: DateStr = today()) {
  const from = addDays(ref, -90)
  const txs = data.transactions.filter((t) => isVariable(t) && t.date > from && t.date <= ref)
  const first = txs.reduce((m, t) => (t.date < m ? t.date : m), ref)
  const span = Math.max(1, diffDays(first, ref))
  const fallback = (budgetsTotal(data) + data.settings.otherExpensesEstimate) / 30
  if (span < 30) return round2(Math.max(fallback, sum(txs.map(spendValue)) / 30))
  return round2(Math.max(0, sum(txs.map(spendValue)) / span))
}

export interface ProjectionPoint { date: DateStr; value: number; events: Array<{ label: string; amount: number }> }

export function projection(data: AppData, ref: DateStr = today(), days = 60) {
  const ov = monthOverview(data, ref)
  const end = addDays(ref, days)
  const liquidIds = new Set(alive(data.accounts).filter((a) => isLiquid(a) && !a.archived).map((a) => a.id))
  // L'argent réservé dans des coffres ne doit pas être dépensé : il est retiré du solde de départ
  const reserved = reservedInVaults(data)
  const startBalance = balancesSummary(data, ref).liquid - reserved
  const monthRate = ov.variableRemaining / Math.max(1, ov.daysLeft)
  const laterRate = variableDailyRate(data, ref)
  const firstMonthEnd = monthEnd(ref)

  // Échéances : celles en retard non confirmées comptent aujourd'hui, comme dans la prévision de fin de mois
  // (un revenu en retard est signalé par l'indicateur de fiabilité)
  const occ = pendingOccurrences(data, addDays(ref, -40), end, ref)
  const byDay = new Map<DateStr, Array<{ label: string; amount: number }>>()
  const push = (d: DateStr, label: string, amount: number) => { const k = d < ref ? ref : d; byDay.set(k, [...(byDay.get(k) ?? []), { label, amount }]) }
  for (const p of occ) {
    if (!liquidIds.has(p.recurring.accountId)) continue
    push(p.date, p.recurring.name, p.recurring.kind === 'income' ? p.amount : -p.amount)
  }
  // Opérations déjà saisies avec une date future
  for (const t of alive(data.transactions)) {
    if (t.date <= ref || t.date > end) continue
    const eff = sum([...liquidIds].map((id) => txEffect(t, id)))
    if (eff) push(t.date, t.description || 'Opération prévue', eff)
  }

  let bal = startBalance
  const series: ProjectionPoint[] = []
  for (const d of eachDay(ref, end)) {
    const events = byDay.get(d) ?? []
    bal += sum(events.map((e) => e.amount))
    // Dépenses courantes estimées, aujourd'hui compris (même règle que la prévision de fin de mois)
    bal -= d <= firstMonthEnd ? monthRate : laterRate
    series.push({ date: d, value: round2(bal), events })
  }
  const min = series.reduce((m, p) => (p.value < m.value ? p : m), series[0])
  const threshold = data.settings.notif.lowBalanceThreshold || 100
  const firstNegative = series.find((p) => p.value < 0)
  const firstLow = series.find((p) => p.value < threshold)
  return { series, min, firstNegative, firstLow, threshold, startBalance: round2(startBalance), reserved, monthRate: round2(monthRate), laterRate }
}

// ------------------------------------------------------------
// Météo financière (30 jours)
// ------------------------------------------------------------

export type Weather = 'sun' | 'cloud' | 'storm'
export function financialWeather(data: AppData, ref: DateStr = today(), days = 30) {
  const p = projection(data, ref, days)
  const days30 = p.series.slice(0, days).map((pt) => ({ ...pt, weather: (pt.value < 0 ? 'storm' : pt.value < p.threshold ? 'cloud' : 'sun') as Weather }))
  const worst: Weather = days30.some((d) => d.weather === 'storm') ? 'storm' : days30.some((d) => d.weather === 'cloud') ? 'cloud' : 'sun'
  const summary = worst === 'sun' ? 'Grand beau temps : ton solde reste confortable sur 30 jours.'
    : worst === 'cloud' ? `Quelques nuages : ton solde passe sous ${fmt(p.threshold, { decimals: false })} le ${dEnd(p.firstLow!.date)}`
    : `Orage prévu : ton solde passerait à découvert le ${dEnd(p.firstNegative!.date)}`
  return { days: days30, worst, summary, threshold: p.threshold }
}

// ------------------------------------------------------------
// « Je peux me le permettre ? »
// ------------------------------------------------------------

export type AffordVerdict = 'oui' | 'oui_mais' | 'attends'

export function canAfford(data: AppData, price: number, ref: DateStr = today()) {
  const p = projection(data, ref, 60)
  const ov = monthOverview(data, ref)
  const allowance = todayAllowance(data, ref)
  const after = p.series.map((pt) => ({ ...pt, value: round2(pt.value - price) }))
  const minAfter = after.reduce((m, pt) => (pt.value < m.value ? pt : m), after[0])
  const endMonthAfter = round2(ov.forecastEnd - price)
  const newPerDay = round2(Math.max(0, allowance.perDay * ov.daysLeft - price) / ov.daysLeft)
  const reasons: string[] = []
  let verdict: AffordVerdict = 'oui'

  if (minAfter.value < 0) {
    verdict = 'attends'
    reasons.push(`Ton solde passerait à découvert vers le ${fmtDate(minAfter.date, 'day')} (${fmt(minAfter.value)}).`)
  } else if (minAfter.value < p.threshold) {
    verdict = 'oui_mais'
    reasons.push(`Ton solde descendrait à ${fmt(minAfter.value)} vers le ${fmtDate(minAfter.date, 'day')}, sous ton seuil de ${fmt(p.threshold, { decimals: false })}.`)
  }
  if (verdict !== 'attends' && ov.savingsLeftToDo > 0 && endMonthAfter < ov.savingsLeftToDo) {
    verdict = 'oui_mais'
    reasons.push(`Il resterait ${fmt(Math.max(0, endMonthAfter))} en fin de mois, alors que ${fmt(ov.savingsLeftToDo)} d'épargne sont prévus.`)
  }
  if (verdict !== 'attends' && price > allowance.perDay * 3) {
    if (verdict === 'oui') verdict = 'oui_mais'
    reasons.push(`Ton budget par jour passerait de ${fmt(allowance.perDay)} à ${fmt(newPerDay)} jusqu'à la fin du mois.`)
  }
  if (verdict === 'oui') reasons.push(`Ton solde reste au-dessus de ${fmt(p.threshold, { decimals: false })} sur les 60 prochains jours (au plus bas : ${fmt(minAfter.value)}).`)

  // Si « attends » : à partir de quand l'achat passe sans découvert ni seuil franchi
  let from: DateStr | undefined
  if (verdict === 'attends') {
    for (let i = 1; i < p.series.length; i++) {
      const rest = p.series.slice(i)
      if (Math.min(...rest.map((x) => x.value)) - price >= p.threshold) { from = p.series[i].date; break }
    }
  }
  const cost = timeCost(data, price)
  return { verdict, reasons, from, newPerDay, endMonthAfter, minAfter, timeText: cost?.text, perDayBefore: allowance.perDay }
}

// ------------------------------------------------------------
// Fiabilité des chiffres
// ------------------------------------------------------------

export function reliability(data: AppData, ref: DateStr = today()) {
  const reasons: Array<{ ok: boolean; text: string }> = []
  const accs = alive(data.accounts).filter((a) => isLiquid(a) && !a.archived)
  // Chaque compte compte : la synthèse retient le compte le moins à jour
  const perAccount = accs.map((a) => {
    const legacy = accs.some((x) => x.reconciledAt) ? undefined : data.settings.lastReconciledAt
    const set = [a.reconciledAt, a.balanceSetAt, legacy].filter(Boolean).sort().pop()
    return { id: a.id, name: a.name, age: set ? diffDays(set.slice(0, 10), ref) : 999 }
  })
  const age = perAccount.length ? Math.max(...perAccount.map((p) => p.age)) : 999
  const stale = perAccount.filter((p) => p.age > 7)
  reasons.push(age <= 7 ? { ok: true, text: `Soldes pointés avec ta banque il y a ${age === 0 ? 'moins d’un jour' : `${age} jour${age > 1 ? 's' : ''}`}.` }
    : { ok: false, text: age >= 999 && stale.length === perAccount.length ? 'Tes soldes n’ont jamais été pointés avec ta banque.' : `À pointer : ${stale.map((p) => `${p.name} (${p.age >= 999 ? 'jamais' : `il y a ${p.age} j`})`).join(', ')}.` })
  const ov = monthOverview(data, ref)
  const lateIncome = ov.pending.filter((p) => p.recurring.kind === 'income' && p.date < ref)
  reasons.push(lateIncome.length ? { ok: false, text: `${lateIncome.length} revenu${lateIncome.length > 1 ? 's' : ''} attendu${lateIncome.length > 1 ? 's' : ''} pas encore confirmé${lateIncome.length > 1 ? 's' : ''} (${lateIncome.map((p) => p.recurring.name).join(', ')}) : la prévision suppose qu’il${lateIncome.length > 1 ? 's' : ''} arrive${lateIncome.length > 1 ? 'nt' : ''}.` }
    : { ok: true, text: 'Tous les revenus attendus jusqu’à aujourd’hui sont confirmés.' })
  const lastTx = alive(data.transactions).filter((t) => t.date <= ref).sort((a, b) => b.date.localeCompare(a.date))[0]
  const quiet = lastTx ? diffDays(lastTx.date, ref) : 999
  reasons.push(quiet <= 3 ? { ok: true, text: 'Tes dépenses sont saisies au fil de l’eau.' } : { ok: false, text: quiet >= 999 ? 'Aucune opération saisie pour l’instant.' : `Aucune opération saisie depuis ${quiet} jours.` })
  reasons.push({ ok: true, text: `Dépenses courantes à venir estimées à ${fmt(ov.variableRemaining)} d’ici la fin du mois (estimation).` })
  const bad = reasons.filter((r) => !r.ok).length
  const level: 'bonne' | 'moyenne' | 'faible' = bad === 0 ? 'bonne' : bad === 1 ? 'moyenne' : 'faible'
  return { level, reasons, reconciledDaysAgo: age, perAccount }
}

// ------------------------------------------------------------
// Dépenses annuelles à préparer
// ------------------------------------------------------------

export function annualProvisions(data: AppData, ref: DateStr = today()) {
  const items = activeRecurrings(data, 'expense')
    .filter((r: Recurring) => r.frequency === 'yearly' || r.frequency === 'quarterly')
    .map((r) => {
      const next = nextOccurrence(r, addDays(ref, 1))
      if (!next) return null
      // Nombre de mois pour mettre de côté, le mois en cours compris : de mars à septembre, 6 mois
      const months = Math.max(1, (Number(next.slice(0, 4)) - Number(ref.slice(0, 4))) * 12 + Number(next.slice(5, 7)) - Number(ref.slice(5, 7)))
      return { recurring: r, next, months, monthly: round2(r.amount / months), amount: r.amount }
    })
    .filter(Boolean) as Array<{ recurring: Recurring; next: DateStr; months: number; monthly: number; amount: number }>
  items.sort((a, b) => a.next.localeCompare(b.next))
  return { items, monthly: round2(sum(items.map((i) => i.monthly))) }
}

// ------------------------------------------------------------
// Satisfaction des achats
// ------------------------------------------------------------

export function satisfactionCandidates(data: AppData, ref: DateStr = today()) {
  const cats = new Map(data.categories.map((c) => [c.id, c]))
  return alive(data.transactions)
    .filter((t) => t.kind === 'expense' && !t.recurringId && !t.satisfaction && t.date <= addDays(ref, -3) && t.date >= addDays(ref, -14))
    .filter((t) => !cats.get(t.categoryId ?? '')?.essential && netExpense(data, t) >= 15)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3)
}

export function satisfactionSummary(data: AppData, ref: DateStr = today(), days = 90) {
  const from = addDays(ref, -days)
  const rated = alive(data.transactions).filter((t) => t.satisfaction && t.date >= from)
  const regret = rated.filter((t) => t.satisfaction === 'regret')
  return { rated: rated.length, regretCount: regret.length, regretAmount: round2(sum(regret.map((t) => netExpense(data, t)))) }
}

// ------------------------------------------------------------
// Liste d'envies
// ------------------------------------------------------------

export function wishStats(data: AppData) {
  const w = alive(data.wishes ?? [])
  const dropped = w.filter((x) => x.status === 'dropped')
  return { waiting: w.filter((x) => x.status === 'waiting'), ready: w.filter((x) => x.status === 'waiting' && x.decideAfter <= new Date().toISOString()), avoided: round2(sum(dropped.map((x) => x.price))), droppedCount: dropped.length }
}

// ------------------------------------------------------------
// Briefing du jour, selon le ton choisi
// ------------------------------------------------------------

export function dailyBriefing(data: AppData, ref: DateStr = today()) {
  const tone = data.settings.coachTone ?? 'bienveillant'
  const a = todayAllowance(data, ref)
  const p = projection(data, ref, 60)
  const lines: Array<{ kind: 'today' | 'next' | 'risk' | 'good' | 'wish'; text: string }> = []
  const amt = fmt(Math.max(0, a.allowance))
  lines.push({ kind: 'today', text: a.over
    ? (tone === 'exigeant' ? `Tu as dépassé ton budget du jour de ${fmt(-a.allowance)}. Demain, on se rattrape.` : tone === 'pragmatique' ? `Budget du jour dépassé de ${fmt(-a.allowance)}.` : `Tu as un peu dépassé aujourd'hui (${fmt(-a.allowance)}), rien de grave : on ajuste demain.`)
    : (tone === 'exigeant' ? `Aujourd'hui, pas plus de ${amt}.` : tone === 'pragmatique' ? `Disponible aujourd'hui : ${amt}.` : `Tu peux dépenser ${amt} aujourd'hui, tranquille.`) })
  const next = pendingOccurrences(data, addDays(ref, 1), addDays(ref, 7), ref).filter((o) => o.recurring.kind === 'expense')[0]
  if (next) lines.push({ kind: 'next', text: `À anticiper : ${next.recurring.name} (${fmt(next.amount)}) ${diffDays(ref, next.date) === 1 ? 'demain' : `le ${fmtDate(next.date, 'day')}`}, c'est déjà compté.` })
  if (p.firstNegative) lines.push({ kind: 'risk', text: `Attention : découvert prévu vers le ${dEnd(p.firstNegative.date).slice(0, -1)} si rien ne change.` })
  else if (p.firstLow) lines.push({ kind: 'risk', text: `Ton solde passerait sous ${fmt(p.threshold, { decimals: false })} vers le ${dEnd(p.firstLow.date)}` })
  const ov = monthOverview(data, ref)
  if (ov.hasPrev && ov.prevExpensesToDate > 0 && ov.expensesDelta < -0.05) lines.push({ kind: 'good', text: `Bonne nouvelle : ${Math.round(-ov.expensesDelta * 100)} % de dépenses en moins que le mois dernier à la même date.` })
  const w = wishStats(data)
  if (w.ready.length) lines.push({ kind: 'wish', text: `${w.ready.length} envie${w.ready.length > 1 ? 's' : ''} attend${w.ready.length > 1 ? 'ent' : ''} ta décision.` })
  return { tone, lines, allowance: a }
}
