// Fonctions ajoutées : frise du mois, mode « mois serré », arrondi, comparateur,
// journal et bilan annuel, dates clés, paliers d'épargne, coût en temps.
import type { AppData, DateStr, Transaction } from './types'
import {
  activeRecurrings, allBudgetStatus, spendValue, alive, balancesSummary, essentialMonthlySpend, expensesOf, goalStats, incomeOf,
  monthOverview, monthTx, monthlyPlan, netSavings, noSpendDays, pendingOccurrences, plannedMonthlyIncome, spentByCategory,
  subscriptions, txInRange, netExpense,
} from './finance'
import {
  addDays, addMonths, daysInMonth, diffDays, fmt, fmtDate, monthEnd, monthKey, monthName, parseDate, round2, shiftMonth, sum, today,
} from './utils'

const catName = (data: AppData, id?: string) => data.categories.find((c) => c.id === id)?.name ?? 'Autres'

// ============================================================ Frise du mois
export interface MonthGauge {
  day: number
  dim: number
  elapsed: number
  /** Enveloppe des dépenses variables du mois : revenus − charges fixes − épargne visée */
  allowance: number
  spent: number
  spentPct: number
  /** −1 (très en avance) → 0 (au rythme) → 1 (dépassement) */
  score: number
  status: 'good' | 'watch' | 'bad'
  color: string
  events: Array<{ day: number; kind: 'income' | 'bill'; label: string; amount: number }>
}

export function monthGauge(data: AppData, ref: DateStr = today()): MonthGauge {
  const ov = monthOverview(data, ref)
  const d = parseDate(ref)
  const dim = daysInMonth(d.getFullYear(), d.getMonth())
  const day = d.getDate()
  const elapsed = day / dim
  const fixed = monthlyPlan(data).fixed
  const allowance = Math.max(1, round2(Math.max(ov.income, plannedMonthlyIncome(data)) - fixed - ov.savingsTarget))
  const spent = Math.max(0, sum(monthTx(data, ov.mk).filter((t) => !t.recurringId && t.date <= ref).map(spendValue)))
  const spentPct = spent / allowance
  const gap = spentPct - elapsed
  const score = Math.max(-1, Math.min(1, spentPct >= 1 ? 1 : gap / 0.3))
  const status = spentPct >= 1 || gap > 0.2 ? 'bad' : gap > 0.05 ? 'watch' : 'good'
  // teinte continue : vert (140) → orange (35) → rouge (0)
  const hue = score <= 0 ? 140 : score < 0.5 ? 140 - (score / 0.5) * 105 : 35 - ((score - 0.5) / 0.5) * 35
  const events = pendingOccurrences(data, ov.mk + '-01', monthEnd(ref), ref).map((p) => ({
    day: parseDate(p.date).getDate(), kind: p.recurring.kind === 'income' ? ('income' as const) : ('bill' as const), label: p.recurring.name, amount: p.amount,
  }))
  return { day, dim, elapsed, allowance, spent, spentPct, score, status, color: `hsl(${Math.round(hue)} 78% 50%)`, events }
}

// ============================================================ Mode « mois serré »
export function tightPlan(data: AppData, ref: DateStr = today()) {
  const ov = monthOverview(data, ref)
  const mode = data.settings.tightMode ?? 'auto'
  const deficit = round2(Math.max(0, -ov.forecastAfterSavings))
  const active = mode === 'on' || (mode === 'auto' && (ov.forecastEnd < 0 || ov.forecastAfterSavings < -20))
  // Réduction proportionnelle des budgets restants pour combler le déficit
  const remaining = ov.statuses.map((s) => ({ s, left: Math.max(0, s.remaining) }))
  const otherLeft = Math.max(0, ov.otherEst - ov.unbudgetedSpent)
  const pool = sum(remaining.map((r) => r.left)) + otherLeft
  const cutRatio = pool > 0 ? Math.min(1, deficit / pool) : 0
  const cuts = remaining.map(({ s, left }) => ({ label: s.label, icon: s.category?.icon, color: s.category?.color, before: left, after: round2(left * (1 - Math.max(cutRatio, mode === 'on' && deficit === 0 ? 0.25 : 0))) }))
  const otherAfter = round2(otherLeft * (1 - Math.max(cutRatio, mode === 'on' && deficit === 0 ? 0.25 : 0)))
  const variableAllowed = round2(sum(cuts.map((c) => c.after)) + otherAfter)
  const perDay = round2(variableAllowed / Math.max(1, ov.daysLeft))
  return { active, mode, deficit, cuts, otherBefore: otherLeft, otherAfter, variableAllowed, perDay, daysLeft: ov.daysLeft, covered: cutRatio < 1 || deficit === 0 }
}

// ============================================================ Arrondi (simple suggestion)
export function roundUp(txs: Transaction[]) {
  const exp = txs.filter((t) => t.kind === 'expense')
  const total = round2(exp.reduce((a, t) => a + (Math.ceil(t.amount - 1e-9) - t.amount), 0))
  return { total, count: exp.length, yearly: round2(total * 52) }
}

// ============================================================ Comparateur « toi il y a 3 mois »
export function compareThreeMonths(data: AppData, ref: DateStr = today()) {
  const nowFrom = addDays(ref, -29)
  const thenTo = addDays(ref, -91)
  const thenFrom = addDays(thenTo, -29)
  const a = txInRange(data, nowFrom, ref)
  const b = txInRange(data, thenFrom, thenTo)
  const ca = spentByCategory(a)
  const cb = spentByCategory(b)
  const ids = [...new Set([...ca.keys(), ...cb.keys()])]
  const rows = ids.map((id) => ({ id, name: catName(data, id), icon: data.categories.find((c) => c.id === id)?.icon, color: data.categories.find((c) => c.id === id)?.color, now: ca.get(id) ?? 0, then: cb.get(id) ?? 0 }))
    .sort((x, y) => Math.max(y.now, y.then) - Math.max(x.now, x.then)).slice(0, 6)
  return {
    hasThen: b.length > 0,
    period: { now: [nowFrom, ref], then: [thenFrom, thenTo] },
    expenses: { now: expensesOf(a), then: expensesOf(b) },
    saved: { now: netSavings(data, a), then: netSavings(data, b) },
    noSpend: { now: noSpendDays(data, nowFrom, ref).length, then: noSpendDays(data, thenFrom, thenTo).length },
    rows,
  }
}

// ============================================================ Journal du mois
export function monthJournal(data: AppData, mk: string): string {
  const txs = monthTx(data, mk)
  if (!txs.length) return ''
  const inc = incomeOf(txs)
  const exp = expensesOf(txs)
  const saved = netSavings(data, txs)
  const st = allBudgetStatus(data, mk + '-28', mk)
  const kept = st.filter((s) => s.state !== 'over').length
  const by = [...spentByCategory(txs).entries()].sort((x, y) => y[1] - x[1])
  const prev = monthTx(data, shiftMonth(mk, -1))
  const end = mk === monthKey(today()) ? today() : monthEnd(mk + '-01')
  const nsd = noSpendDays(data, mk + '-01', end).length
  const mood = inc > 0 && (inc - exp) / inc >= 0.3 ? 'Mois maîtrisé' : exp > inc && inc > 0 ? 'Mois un peu chargé' : 'Mois correct'
  const parts = [`${monthName(mk).replace(/^\w/, (c) => c.toUpperCase())} : ${mood.toLowerCase()}.`]
  if (saved > 0) parts.push(`${fmt(saved, { decimals: false })} mis de côté.`)
  if (st.length) parts.push(kept === st.length ? 'Tous tes budgets ont tenu.' : `${kept} budget${kept > 1 ? 's' : ''} sur ${st.length} tenu${kept > 1 ? 's' : ''}.`)
  if (by[0]) parts.push(`Premier poste : ${catName(data, by[0][0]).toLowerCase()} (${fmt(by[0][1], { decimals: false })}).`)
  if (nsd >= 5) parts.push(`${nsd} journées sans dépense.`)
  if (prev.length) { const d = exp - expensesOf(prev); if (Math.abs(d) >= 10) parts.push(d < 0 ? `${fmt(-d, { decimals: false })} de dépenses en moins que le mois précédent.` : `${fmt(d, { decimals: false })} de dépenses en plus que le mois précédent.`) }
  return parts.join(' ')
}

// ============================================================ Bilan de l'année (façon « Wrapped »)
export function yearWrapped(data: AppData, year: number, ref: DateStr = today()) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= monthKey(ref))
  const per = months.map((m) => { const t = monthTx(data, m); return { mk: m, inc: incomeOf(t), exp: expensesOf(t), saved: netSavings(data, t), n: t.length } }).filter((m) => m.n > 0)
  const all = txInRange(data, `${year}-01-01`, `${year}-12-31`)
  const by = [...spentByCategory(all).entries()].sort((x, y) => y[1] - x[1])
  const best = [...per].sort((x, y) => y.saved - x.saved)[0]
  const thrift = [...per].filter((m) => m.mk < monthKey(ref) || per.length === 1).sort((x, y) => x.exp - y.exp)[0]
  const end = `${year}-12-31` < ref ? `${year}-12-31` : ref
  const firstDay = per[0] ? per[0].mk + '-01' : end
  const nsd = noSpendDays(data, firstDay, end).length
  const goalsDone = alive(data.goals).filter((g) => (g.achievedAt ?? '').startsWith(String(year)))
  const biggest = [...all].filter((t) => t.kind === 'expense').map((t) => ({ ...t, amount: netExpense(data, t) })).sort((x, y) => y.amount - x.amount)[0]
  const merchants = new Map<string, number>()
  for (const t of all) if (t.kind === 'expense' && t.description && !t.recurringId) merchants.set(t.description, (merchants.get(t.description) ?? 0) + 1)
  const fav = [...merchants.entries()].sort((x, y) => y[1] - x[1])[0]
  return {
    year, months: per.length,
    income: sum(per.map((m) => m.inc)), expenses: sum(per.map((m) => m.exp)), saved: sum(per.map((m) => m.saved)),
    topCats: by.slice(0, 3).map(([id, v]) => ({ name: catName(data, id), value: v, icon: data.categories.find((c) => c.id === id)?.icon, color: data.categories.find((c) => c.id === id)?.color })),
    best, thrift, noSpend: nsd, goalsDone, biggest, fav,
    journal: per.map((m) => ({ mk: m.mk, text: monthJournal(data, m.mk) })),
  }
}

// ============================================================ Dates clés
export interface KeyDateItem { id: string; date: DateStr; label: string; detail?: string; icon: string; custom?: boolean }

export function keyDates(data: AppData, ref: DateStr = today(), horizonMonths = 12): KeyDateItem[] {
  const out: KeyDateItem[] = []
  const end = addMonths(ref, horizonMonths)
  const y = Number(ref.slice(0, 4))
  for (const r of activeRecurrings(data, 'income')) {
    if (r.endDate && r.endDate >= ref && r.endDate <= end) out.push({ id: 'end-' + r.id, date: r.endDate, label: `Fin : ${r.name}`, detail: 'Anticipe la baisse de revenus.', icon: 'Hourglass' })
  }
  for (const s of subscriptions(data, ref)) {
    if (s.recurring.active && s.recurring.frequency === 'yearly' && s.next && s.next <= end) out.push({ id: 'sub-' + s.recurring.id, date: s.next, label: `Renouvellement : ${s.recurring.name}`, detail: fmt(s.recurring.amount), icon: 'Repeat' })
  }
  for (const g of alive(data.goals).filter((g) => !g.archived && g.targetDate && g.targetDate >= ref && g.targetDate <= end)) {
    out.push({ id: 'goal-' + g.id, date: g.targetDate!, label: `Objectif : ${g.name}`, detail: `${Math.round(goalStats(data, g, ref).pct * 100)} % atteint`, icon: 'Target' })
  }
  for (const yy of [y, y + 1]) {
    // Dates fixées par la réglementation (révision du taux des livrets réglementés, en principe)
    for (const md of ['02-01', '08-01']) {
      const d = `${yy}-${md}`
      if (d >= ref && d <= end) out.push({ id: 'rate-' + d, date: d, label: 'Révision possible du taux du Livret A et du LEP', detail: 'Vérifie le nouveau taux sur service-public.fr et mets-le à jour dans Comptes.', icon: 'Landmark' })
    }
    const tax = `${yy}-04-15`
    if (tax >= ref && tax <= end) out.push({ id: 'tax-' + yy, date: tax, label: 'Déclaration de revenus (vers avril-juin)', detail: 'Les dates exactes sont publiées chaque année sur impots.gouv.fr.', icon: 'Landmark' })
  }
  for (const k of data.settings.keyDates ?? []) if (k.date >= ref && k.date <= end) out.push({ id: k.id, date: k.date, label: k.label, icon: 'CalendarDays', custom: true })
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

// ============================================================ Paliers d'épargne
export const MILESTONES = [250, 500, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 30000, 50000]

export function milestoneReached(data: AppData, ref: DateStr = today()) {
  const savings = balancesSummary(data, ref).savings
  const seen = data.settings.milestonesSeen
  const reached = MILESTONES.filter((m) => savings >= m)
  if (!seen) return { init: reached, fresh: undefined as number | undefined, savings }
  const fresh = reached.filter((m) => !seen.includes(m)).pop()
  return { init: undefined, fresh, savings }
}

export function milestoneMeaning(data: AppData, amount: number) {
  const ess = essentialMonthlySpend(data)
  const months = ess > 0 ? amount / ess : 0
  return months >= 1 ? `De quoi couvrir ${months.toFixed(1).replace('.', ',')} mois de dépenses essentielles.` : `Tu as fait le premier pas de ton matelas de sécurité.`
}

// ============================================================ Coût en temps (achats impulsifs)
const PLEASURE = ['Shopping', 'Loisirs']
const PLEASURE_SUBS = ['Livraison', 'Fast-food', 'Bar', 'Jeux vidéo', 'Vêtements', 'High-tech']

export function isCompulsiveCandidate(data: AppData, t: Pick<Transaction, 'kind' | 'amount' | 'categoryId' | 'subcategory' | 'impulse' | 'recurringId'>) {
  if (t.kind !== 'expense' || t.recurringId) return false
  if (t.impulse) return true
  const c = data.categories.find((x) => x.id === t.categoryId)
  if (!c || c.essential) return false
  return t.amount >= 15 && (PLEASURE.includes(c.name) || (t.subcategory ? PLEASURE_SUBS.includes(t.subcategory) : false))
}

export function timeCost(data: AppData, amount: number) {
  const income = plannedMonthlyIncome(data)
  if (income <= 0) return null
  const perDay = income / 30
  const perHour = income / 151.67 // durée légale mensuelle à temps plein
  const days = amount / perDay
  const hours = amount / perHour
  const isUnemp = activeRecurrings(data, 'income').some((r) => r.incomeType === 'chomage')
  const daysTxt = `${days < 1 ? days.toFixed(1).replace('.', ',') : Math.round(days)} jour${days >= 2 ? 's' : ''} ${isUnemp ? "d'allocation" : 'de revenus'}`
  const hoursTxt = `${hours < 10 ? hours.toFixed(1).replace('.', ',') : Math.round(hours)} h de travail`
  return { days, hours, text: `≈ ${daysTxt} · ${hoursTxt}` }
}

// ============================================================ Remboursements
export function iouSummary(data: AppData, ref: DateStr = today()) {
  const open = alive(data.ious).filter((i) => !i.settledAt)
  const owed = sum(open.filter((i) => i.direction === 'owed_to_me').map((i) => i.amount))
  const owe = sum(open.filter((i) => i.direction === 'i_owe').map((i) => i.amount))
  const late = open.filter((i) => i.dueDate && i.dueDate < ref)
  const soon = open.filter((i) => i.dueDate && i.dueDate >= ref && diffDays(ref, i.dueDate) <= 3)
  return { open, owed, owe, late, soon }
}

export { fmtDate }
