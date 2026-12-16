// Moteur de calcul financier de Pécule.
// Fonctions pures, sans dépendance au navigateur : elles sont utilisées à la fois
// par l'application et par les fonctions serveur (notifications planifiées).

import type { Account, AppData, Budget, Category, DateStr, Goal, Recurring, Transaction } from './types'
import { ACCOUNT_TYPES } from './defaults'
import {
  addDays, addMonths, clamp, daysInMonth, diffDays, eachDay, monthEnd, monthKey, monthStart,
  monthsBetween, normalize, parseDate, round2, shiftMonth, sum, today,
} from './utils'

export const alive = <T extends { deleted?: boolean }>(arr: T[]) => arr.filter((x) => !x.deleted)

// ============================================================
// Récurrences
// ============================================================

const FREQ_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 }

/** Montant mensuel équivalent d'une récurrence */
export function monthlyEquivalent(r: Pick<Recurring, 'amount' | 'frequency'>) {
  if (r.frequency === 'weekly') return round2((r.amount * 52) / 12)
  return round2(r.amount / (FREQ_MONTHS[r.frequency] ?? 1))
}

/** Toutes les échéances d'une récurrence entre from et to (inclus) */
export function occurrences(r: Recurring, from: DateStr, to: DateStr): DateStr[] {
  if (!r.active || r.deleted) return []
  const out: DateStr[] = []
  const end = r.endDate && r.endDate < to ? r.endDate : to
  if (end < r.startDate) return out
  if (r.frequency === 'weekly') {
    let d = r.startDate
    if (d < from) {
      const k = Math.floor(diffDays(d, from) / 7)
      d = addDays(d, k * 7)
    }
    for (; d <= end; d = addDays(d, 7)) if (d >= from) out.push(d)
    return out
  }
  const step = FREQ_MONTHS[r.frequency] ?? 1
  const anchor = parseDate(r.startDate).getDate()
  let k = 0
  if (r.startDate < from) k = Math.max(0, Math.floor(monthsBetween(r.startDate, from) / step) - 1)
  for (let i = 0; i < 2000; i++, k++) {
    const d = addMonths(r.startDate, k * step, anchor)
    if (d > end) break
    if (d >= from) out.push(d)
  }
  return out
}

export function nextOccurrence(r: Recurring, from: DateStr = today()): DateStr | undefined {
  return occurrences(r, from, addMonths(from, 13))[0]
}

export function isPosted(data: AppData, r: Recurring, date: DateStr) {
  return data.transactions.some((t) => !t.deleted && t.recurringId === r.id && t.occurrence === date)
}

export interface PendingOccurrence {
  recurring: Recurring
  date: DateStr
  amount: number
  overdue: boolean
}

/** Échéances non encore enregistrées (ni ignorées) sur une période */
export function pendingOccurrences(data: AppData, from: DateStr, to: DateStr, ref: DateStr = today()): PendingOccurrence[] {
  const posted = new Set(
    data.transactions.filter((t) => !t.deleted && t.recurringId && t.occurrence).map((t) => `${t.recurringId}|${t.occurrence}`),
  )
  const out: PendingOccurrence[] = []
  for (const r of alive(data.recurrings)) {
    for (const d of occurrences(r, from, to)) {
      if (posted.has(`${r.id}|${d}`) || r.skipped?.includes(d)) continue
      out.push({ recurring: r, date: d, amount: r.amount, overdue: d < ref })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

export function transactionFromOccurrence(r: Recurring, date: DateStr, amount = r.amount): Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    kind: r.kind,
    amount: round2(amount),
    date,
    categoryId: r.categoryId,
    subcategory: r.subcategory,
    accountId: r.accountId,
    debtAccountId: r.debtAccountId,
    paymentMethod: r.paymentMethod,
    description: r.name,
    recurring: true,
    recurringId: r.id,
    occurrence: date,
  }
}

/** Échéances à enregistrer automatiquement (prélèvements passés non saisis) */
export function dueAutoPosts(data: AppData, ref: DateStr = today()) {
  const from = addDays(ref, -62)
  // Une échéance déjà enregistrée automatiquement puis supprimée (même identifiant) n'est pas recréée
  // (y compris les anciennes saisies automatiques, retrouvées par prélèvement et date)
  const known = new Set(data.transactions.map((t) => t.id))
  const removed = new Set(data.transactions.filter((t) => t.deleted && t.recurringId && t.occurrence).map((t) => `${t.recurringId}|${t.occurrence}`))
  return pendingOccurrences(data, from, ref, ref).filter((p) => p.recurring.autoPost && !known.has(autoPostId(p.recurring.id, p.date)) && !removed.has(`${p.recurring.id}|${p.date}`))
}

/** Identifiant fixe d'un prélèvement enregistré automatiquement : deux appareils créent la même ligne, pas un doublon */
export const autoPostId = (recurringId: string, date: DateStr) => `auto-${recurringId}-${date}`

// ============================================================
// Comptes et soldes
// ============================================================

/** Effet signé d'une opération sur un compte */
export function txEffect(t: Transaction, accountId: string): number {
  if (t.deleted) return 0
  let v = 0
  if (t.kind === 'expense') {
    if (t.accountId === accountId) v -= t.amount
    if (t.debtAccountId === accountId) v += t.amount
  } else if (t.kind === 'income') {
    if (t.accountId === accountId) v += t.amount
  } else {
    if (t.accountId === accountId) v -= t.amount
    if (t.toAccountId === accountId) v += t.amount
  }
  return v
}

/** L'opération était-elle déjà incluse dans le solde saisi par l'utilisateur ? */
export function includedInInitial(t: Transaction, acc: Account) {
  if (t.date < acc.balanceDate) return true
  if (t.date > acc.balanceDate) return false
  // même jour : incluse seulement si elle a été enregistrée avant la saisie du solde
  // (les échéances passées enregistrées automatiquement restent incluses)
  if (!acc.balanceSetAt) return true
  return t.createdAt <= acc.balanceSetAt || (Boolean(t.recurringId) && (t.occurrence ?? t.date) < acc.balanceDate)
}

/**
 * Solde d'un compte à une date.
 * Le solde saisi (initialBalance) est réputé inclure toutes les opérations antérieures
 * à sa saisie : solde(d) = initial + Σ(opérations ≤ d) − Σ(opérations déjà incluses).
 */
export function accountBalance(data: AppData, acc: Account, at: DateStr = today()): number {
  let v = acc.initialBalance * 100
  for (const t of data.transactions) {
    if (t.deleted) continue
    const e = txEffect(t, acc.id)
    if (!e) continue
    if (t.date <= at) v += e * 100
    if (includedInInitial(t, acc)) v -= e * 100
  }
  return Math.round(v) / 100
}

export function balanceSeries(data: AppData, accounts: Account[], from: DateStr, to: DateStr) {
  const days = eachDay(from, to)
  const start = sum(accounts.map((a) => accountBalance(data, a, addDays(from, -1))))
  const ids = new Set(accounts.map((a) => a.id))
  const delta = new Map<string, number>()
  for (const t of data.transactions) {
    if (t.deleted || t.date < from || t.date > to) continue
    let e = 0
    for (const id of ids) e += txEffect(t, id)
    if (e) delta.set(t.date, (delta.get(t.date) ?? 0) + e)
  }
  let cur = start
  return days.map((d) => {
    cur = round2(cur + (delta.get(d) ?? 0))
    return { date: d, value: cur }
  })
}

export const isLiquid = (a: Account) => ACCOUNT_TYPES[a.type]?.liquid ?? false
export const isSavings = (a: Account) => ACCOUNT_TYPES[a.type]?.savings ?? false
export const isDebt = (a: Account) => a.type === 'credit'

export function balancesSummary(data: AppData, at: DateStr = today()) {
  const accounts = alive(data.accounts).filter((a) => !a.archived)
  const rows = accounts.map((a) => ({ account: a, balance: accountBalance(data, a, at) }))
  const liquid = sum(rows.filter((r) => isLiquid(r.account)).map((r) => r.balance))
  const savings = sum(rows.filter((r) => isSavings(r.account)).map((r) => r.balance))
  const debts = sum(rows.filter((r) => isDebt(r.account)).map((r) => r.balance))
  const netWorth = sum(rows.filter((r) => r.account.includeInNetWorth).map((r) => r.balance))
  /** Épargne de précaution : hors placements à long terme ou bloqués */
  const safety = sum(rows.filter((r) => isSavings(r.account) && r.account.type !== 'placement').map((r) => r.balance))
  return { rows, liquid, savings, debts, netWorth, safety }
}

// ============================================================
// Opérations d'un mois
// ============================================================

export function txInRange(data: AppData, from: DateStr, to: DateStr) {
  return data.transactions.filter((t) => !t.deleted && t.date >= from && t.date <= to)
}

export function monthTx(data: AppData, mk: string) {
  return txInRange(data, mk + '-01', monthEnd(mk + '-01'))
}

const savingsIds = (data: AppData) => new Set(alive(data.accounts).filter(isSavings).map((a) => a.id))

/** Épargne nette sur une liste d'opérations : virements vers l'épargne − retraits */
export function netSavings(data: AppData, txs: Transaction[]) {
  const ids = savingsIds(data)
  let v = 0
  for (const t of txs) {
    if (t.kind !== 'transfer') continue
    const toS = t.toAccountId ? ids.has(t.toAccountId) : false
    const fromS = ids.has(t.accountId)
    if (toS && !fromS) v += t.amount
    if (fromS && !toS) v -= t.amount
  }
  return round2(v)
}

/** Remboursement rattaché à une dépense partagée (ce n'est pas un revenu) */
export const isReimbursement = (t: Transaction) => t.kind === 'income' && Boolean(t.reimbursesTxId)

/** Poids d'une opération dans les dépenses : +montant pour une dépense, −montant pour un remboursement */
export function spendValue(t: Transaction) {
  if (t.kind === 'expense') return t.amount
  if (isReimbursement(t)) return -t.amount
  return 0
}

export function incomeOf(txs: Transaction[]) {
  return sum(txs.filter((t) => t.kind === 'income' && !t.reimbursesTxId).map((t) => t.amount))
}
/** Dépenses nettes : les remboursements reçus viennent en déduction */
export function expensesOf(txs: Transaction[]) {
  return sum(txs.map(spendValue))
}

export function spentByCategory(txs: Transaction[]) {
  const m = new Map<string, number>()
  for (const t of txs) {
    const v = spendValue(t)
    if (!v) continue
    const k = t.categoryId ?? 'none'
    m.set(k, round2((m.get(k) ?? 0) + v))
  }
  return m
}

/** Montant remboursé sur une dépense partagée */
/** Ce qu'une dépense coûte vraiment : son montant moins les remboursements reçus (dépense partagée) */
export function netExpense(data: AppData, t: Transaction) {
  if (t.kind !== 'expense') return 0
  return round2(Math.max(0, t.amount - reimbursedFor(data, t.id)))
}

export function reimbursedFor(data: AppData, txId: string) {
  return sum(data.transactions.filter((t) => !t.deleted && t.reimbursesTxId === txId).map((t) => t.amount))
}

// ============================================================
// Charges et revenus prévisionnels
// ============================================================

export function activeRecurrings(data: AppData, kind: 'income' | 'expense', mk: string = monthKey(today())) {
  const start = mk + '-01'
  const end = monthEnd(start)
  return alive(data.recurrings).filter((r) => r.kind === kind && r.active && r.startDate <= end && (!r.endDate || r.endDate >= start))
}

export function plannedMonthlyIncome(data: AppData, mk?: string) {
  return sum(activeRecurrings(data, 'income', mk).map(monthlyEquivalent))
}
export function fixedMonthlyCharges(data: AppData, mk?: string) {
  return sum(activeRecurrings(data, 'expense', mk).map(monthlyEquivalent))
}
export function budgetsTotal(data: AppData) {
  return sum(alive(data.budgets).map((b) => b.amount))
}

/** Plan mensuel type : revenus − charges fixes − budgets − autres dépenses estimées */
export function monthlyPlan(data: AppData, mk?: string) {
  const income = plannedMonthlyIncome(data, mk)
  const fixed = fixedMonthlyCharges(data, mk)
  const budgets = budgetsTotal(data)
  const other = data.settings.otherExpensesEstimate
  const committed = sum([fixed, budgets])
  const leftBeforeOther = round2(income - committed)
  const left = round2(leftBeforeOther - other)
  return { income, fixed, budgets, other, committed, leftBeforeOther, left }
}

// ============================================================
// Budgets
// ============================================================

export type BudgetState = 'ok' | 'watch' | 'over'

export interface BudgetStatus {
  budget: Budget
  category?: Category
  label: string
  carry: number
  effective: number
  spent: number
  remaining: number
  pct: number
  /** Dépense attendue à ce stade du mois si le rythme était régulier */
  expectedByNow: number
  /** rythme : 1 = conforme, >1 = trop rapide */
  pace: number
  projected: number
  risk: number
  perDay: number
  state: BudgetState
}

function budgetSpent(txs: Transaction[], b: Budget) {
  return sum(txs.filter((t) => t.categoryId === b.categoryId && (!b.subcategory || t.subcategory === b.subcategory)).map(spendValue))
}

/** Report cumulé des montants non utilisés des mois précédents (12 mois max) */
export function budgetCarry(data: AppData, b: Budget, mk: string): number {
  if (!b.rollover) return 0
  let carry = 0
  const months: string[] = []
  for (let i = 12; i >= 1; i--) {
    const m = shiftMonth(mk, -i)
    if (m >= b.startMonth) months.push(m)
  }
  for (const m of months) {
    const spent = budgetSpent(monthTx(data, m), b)
    carry = Math.max(0, round2(carry + b.amount - spent))
  }
  return carry
}

export function budgetStatus(data: AppData, b: Budget, ref: DateStr = today(), mk: string = monthKey(ref)): BudgetStatus {
  const category = data.categories.find((c) => c.id === b.categoryId)
  const txs = monthTx(data, mk)
  const spent = budgetSpent(txs, b)
  const carry = budgetCarry(data, b, mk)
  const effective = round2(b.amount + carry)
  const d = parseDate(mk + '-01')
  const dim = daysInMonth(d.getFullYear(), d.getMonth())
  const curMk = monthKey(ref)
  const dayIdx = mk < curMk ? dim : mk > curMk ? 0 : parseDate(ref).getDate()
  const elapsed = dayIdx / dim
  const expectedByNow = round2(effective * elapsed)
  const pace = expectedByNow > 0 ? spent / expectedByNow : spent > 0 ? 2 : 0
  // projection prudente : on ne projette pas une dépense ponctuelle en tout début de mois
  const projected = dayIdx >= dim ? spent : dayIdx >= 5 ? round2((spent / dayIdx) * dim) : Math.max(spent, round2(effective * 0.5 + spent * 0.5))
  const remaining = round2(effective - spent)
  const daysLeft = Math.max(1, dim - dayIdx + 1)
  const pctv = effective > 0 ? spent / effective : spent > 0 ? 1.01 : 0
  const risk = effective > 0 ? clamp((projected - effective) / effective + 0.5, 0, 1) : spent > 0 ? 1 : 0
  let state: BudgetState = 'ok'
  if (spent > effective) state = 'over'
  else if (pctv >= data.settings.notif.budgetWarnPct || (dayIdx >= 5 && projected > effective * 1.05)) state = 'watch'
  return {
    budget: b,
    category,
    label: b.subcategory ? b.subcategory : category?.name ?? 'Budget',
    carry,
    effective,
    spent,
    remaining,
    pct: pctv,
    expectedByNow,
    pace,
    projected,
    risk,
    perDay: round2(Math.max(0, remaining) / daysLeft),
    state,
  }
}

export function allBudgetStatus(data: AppData, ref: DateStr = today(), mk?: string) {
  return alive(data.budgets).map((b) => budgetStatus(data, b, ref, mk ?? monthKey(ref)))
}

// ============================================================
// Vue d'ensemble du mois (tableau de bord)
// ============================================================

export function monthOverview(data: AppData, ref: DateStr = today()) {
  const mk = monthKey(ref)
  const start = monthStart(ref)
  const end = monthEnd(ref)
  const d = parseDate(ref)
  const dim = daysInMonth(d.getFullYear(), d.getMonth())
  const day = d.getDate()
  const daysLeft = dim - day + 1

  const txs = txInRange(data, start, ref)
  const futureTxs = txInRange(data, addDays(ref, 1), end)
  const incomeReceived = incomeOf(txs)
  const expensesDone = expensesOf(txs)
  const pending = pendingOccurrences(data, start, end, ref)
  const incomeExpected = sum(pending.filter((p) => p.recurring.kind === 'income').map((p) => p.amount)) + incomeOf(futureTxs)
  const billsRemaining = sum(pending.filter((p) => p.recurring.kind === 'expense').map((p) => p.amount)) + expensesOf(futureTxs)
  const savedThisMonth = netSavings(data, txs)

  // Dépenses variables restantes projetées (prudentes)
  const statuses = allBudgetStatus(data, ref, mk)
  const budgetLeft = sum(statuses.map((s) => Math.max(0, s.effective - s.spent, s.projected - s.spent)))
  const budgetCats = alive(data.budgets)
  const isBudgeted = (t: Transaction) => budgetCats.some((b) => b.categoryId === t.categoryId && (!b.subcategory || b.subcategory === t.subcategory))
  const unbudgetedSpent = sum(txs.filter((t) => !t.recurringId && !isBudgeted(t)).map(spendValue))
  const otherEst = data.settings.otherExpensesEstimate
  const unbudgetedPace = day >= 7 ? (unbudgetedSpent / day) * dim : 0
  const otherLeft = round2(Math.max(0, otherEst - unbudgetedSpent, unbudgetedPace - unbudgetedSpent))
  const variableRemaining = round2(budgetLeft + otherLeft)

  const { liquid } = balancesSummary(data, ref)
  const income = round2(incomeReceived + incomeExpected)
  const resteAVivre = round2(income - expensesDone - billsRemaining - Math.max(0, savedThisMonth))
  const savingsTarget = data.settings.monthlySavingsTarget
  const savingsLeftToDo = round2(Math.max(0, savingsTarget - savedThisMonth))
  const dailyBudget = round2(Math.max(0, resteAVivre - savingsLeftToDo) / daysLeft)

  const forecastEnd = round2(liquid + incomeExpected - billsRemaining - variableRemaining)
  const forecastAfterSavings = round2(forecastEnd - savingsLeftToDo)
  const savingsRate = income > 0 ? (income - expensesDone - billsRemaining - variableRemaining) / income : 0
  const realSavingsRate = incomeReceived > 0 ? (incomeReceived - expensesDone) / incomeReceived : 0

  // Comparaison avec le mois précédent, à date équivalente
  const prevMk = shiftMonth(mk, -1)
  const pd = parseDate(prevMk + '-01')
  const prevDay = Math.min(day, daysInMonth(pd.getFullYear(), pd.getMonth()))
  const prevTxsToDate = txInRange(data, prevMk + '-01', `${prevMk}-${String(prevDay).padStart(2, '0')}`)
  const prevAll = monthTx(data, prevMk)
  const prevExpensesToDate = expensesOf(prevTxsToDate)
  const prevExpenses = expensesOf(prevAll)
  const prevIncome = incomeOf(prevAll)
  const expensesDelta = prevExpensesToDate > 0 ? (expensesDone - prevExpensesToDate) / prevExpensesToDate : 0

  return {
    mk, day, dim, daysLeft,
    incomeReceived: round2(incomeReceived), incomeExpected: round2(incomeExpected), income,
    expensesDone, billsRemaining: round2(billsRemaining), variableRemaining,
    savedThisMonth, savingsTarget, savingsLeftToDo,
    resteAVivre, dailyBudget, forecastEnd, forecastAfterSavings,
    savingsRate, realSavingsRate,
    prevExpensesToDate, prevExpenses, prevIncome, expensesDelta, hasPrev: prevAll.length > 0,
    pending, statuses, liquid, unbudgetedSpent, otherEst,
  }
}

// ============================================================
// Objectifs d'épargne
// ============================================================

/** Argent réservé dans des coffres sur les comptes disponibles (à ne pas dépenser) */
export function reservedInVaults(data: AppData) {
  const liquidIds = new Set(alive(data.accounts).filter((a) => isLiquid(a) && !a.archived).map((a) => a.id))
  return round2(sum(alive(data.goals).filter((g) => g.vault && !g.archived && (!g.accountId || liquidIds.has(g.accountId))).map((g) => Math.max(0, g.initialAmount))))
}
export function goalSaved(data: AppData, g: Goal) {
  let v = g.initialAmount
  for (const t of data.transactions) {
    if (t.deleted || t.goalId !== g.id || t.kind !== 'transfer') continue
    if (t.toAccountId === g.accountId) v += t.amount
    else if (t.accountId === g.accountId) v -= t.amount
  }
  return round2(v)
}

export function goalStats(data: AppData, g: Goal, ref: DateStr = today()) {
  const saved = goalSaved(data, g)
  const remaining = round2(Math.max(0, g.target - saved))
  const pctv = g.target > 0 ? clamp(saved / g.target, 0, 1) : 0
  const monthsLeft = g.targetDate ? Math.max(0, monthsBetween(ref, g.targetDate)) : undefined
  const monthlyNeeded = monthsLeft !== undefined ? (monthsLeft > 0.5 ? round2(remaining / monthsLeft) : remaining) : undefined
  // Contribution moyenne réelle des 3 derniers mois
  const from = addMonths(ref, -3)
  let contrib = 0
  for (const t of data.transactions) {
    if (t.deleted || t.goalId !== g.id || t.kind !== 'transfer' || t.date < from || t.date > ref) continue
    contrib += t.toAccountId === g.accountId ? t.amount : -t.amount
  }
  const avgMonthly = round2(contrib / 3)
  const pace = g.monthlyPlan > 0 ? g.monthlyPlan : avgMonthly
  const monthsToGo = remaining <= 0 ? 0 : pace > 0 ? Math.ceil(remaining / pace) : Infinity
  const estimatedDate = Number.isFinite(monthsToGo) ? addMonths(ref, monthsToGo) : undefined
  const onTrack = !g.targetDate || (estimatedDate !== undefined && estimatedDate <= g.targetDate)
  const sims = [0.5, 0.75, 1, 1.25, 1.5, 2].map((f) => {
    const monthly = round2(Math.max(10, (pace || 50) * f))
    const m = remaining <= 0 ? 0 : Math.ceil(remaining / monthly)
    return { monthly, months: m, date: addMonths(ref, m) }
  })
  return { saved, remaining, pct: pctv, monthsLeft, monthlyNeeded, avgMonthly, pace, monthsToGo, estimatedDate, onTrack, sims, achieved: saved >= g.target && g.target > 0 }
}

// ============================================================
// Abonnements
// ============================================================

export function subscriptions(data: AppData, ref: DateStr = today()) {
  return alive(data.recurrings)
    .filter((r) => r.kind === 'expense' && r.isSubscription)
    .map((r) => {
      const monthly = monthlyEquivalent(r)
      const reviewed = r.lastReviewedAt ?? r.createdAt.slice(0, 10)
      const stale = diffDays(reviewed, ref) > 180
      const forgotten = r.active && (r.usage === 'rarement' || stale)
      const history = data.transactions.filter((t) => !t.deleted && t.recurringId === r.id).sort((a, b) => b.date.localeCompare(a.date))
      return { recurring: r, monthly, annual: round2(monthly * 12), next: nextOccurrence(r, ref), forgotten, stale, history, totalPaid: sum(history.map((h) => h.amount)) }
    })
    .sort((a, b) => b.annual - a.annual)
}

/** Repère les dépenses qui se répètent chaque mois sans être déclarées comme récurrentes */
export function detectRecurringCandidates(data: AppData, ref: DateStr = today()) {
  const from = addMonths(ref, -4)
  const groups = new Map<string, Transaction[]>()
  for (const t of data.transactions) {
    if (t.deleted || t.kind !== 'expense' || t.recurringId || t.date < from) continue
    const key = normalize(t.description).replace(/[0-9]+/g, '').split(' ').filter(Boolean).slice(0, 3).join(' ')
    if (key.length < 3) continue
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const out: Array<{ key: string; label: string; amount: number; months: number; categoryId?: string; last: DateStr }> = []
  for (const [key, list] of groups) {
    const months = new Set(list.map((t) => monthKey(t.date)))
    if (months.size < 2) continue
    const amounts = list.map((t) => t.amount)
    const avg = sum(amounts) / amounts.length
    if (amounts.some((a) => Math.abs(a - avg) > Math.max(2, avg * 0.15))) continue
    if (list.length > months.size + 1) continue // achats fréquents (courses…), pas un abonnement
    const exists = alive(data.recurrings).some((r) => normalize(r.name).includes(key.split(' ')[0]))
    if (exists) continue
    const last = list.map((t) => t.date).sort().pop()!
    out.push({ key, label: list[0].description, amount: round2(avg), months: months.size, categoryId: list[0].categoryId, last })
  }
  return out
}

// ============================================================
// Dépenses inhabituelles
// ============================================================

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function unusualExpenses(data: AppData, ref: DateStr = today(), days = 7) {
  const factor = data.settings.notif.unusualFactor || 2.5
  const recentFrom = addDays(ref, -days + 1)
  const histFrom = addDays(ref, -120)
  // Montant net : une dépense partagée compte pour la part réellement payée
  const exp = data.transactions.filter((t) => !t.deleted && t.kind === 'expense' && !t.recurringId).map((t) => ({ t, net: t.shared ? Math.min(netExpense(data, t), t.shared.myShare || t.amount) : netExpense(data, t) }))
  const out: Array<{ tx: Transaction; typical: number; ratio: number }> = []
  for (const { t, net } of exp) {
    if (t.date < recentFrom || t.date > ref) continue
    const hist = exp.filter((h) => h.t.id !== t.id && h.t.categoryId === t.categoryId && h.t.date >= histFrom && h.t.date <= ref).map((h) => h.net)
    if (hist.length >= 4) {
      const med = median(hist)
      if (med > 0 && net >= med * factor && net - med >= 20) out.push({ tx: t, typical: round2(med), ratio: net / med })
    } else if (net >= 200) {
      out.push({ tx: t, typical: 0, ratio: 0 })
    }
  }
  return out.sort((a, b) => b.ratio - a.ratio || b.tx.amount - a.tx.amount)
}

// ============================================================
// Score de santé financière (0–100), entièrement expliqué
// ============================================================

export interface ScorePart {
  key: string
  label: string
  score: number
  max: number
  detail: string
  tip: string
}

export function essentialMonthlySpend(data: AppData) {
  const plan = monthlyPlan(data)
  // charges fixes + autres dépenses courantes + moitié des budgets plaisir
  return round2(plan.fixed + plan.other + plan.budgets * 0.5)
}

export function healthScore(data: AppData, ref: DateStr = today()) {
  const plan = monthlyPlan(data)
  const bal = balancesSummary(data, ref)
  const parts: ScorePart[] = []

  // 1. Capacité d'épargne
  const rate = plan.income > 0 ? plan.left / plan.income : 0
  const s1 = round2(clamp(rate / 0.3, 0, 1) * 25)
  parts.push({
    key: 'rate', label: "Capacité d'épargne", score: Math.round(s1), max: 25,
    detail: `Après charges, budgets et dépenses courantes estimées, tu peux mettre de côté environ ${Math.round(rate * 100)} % de tes revenus.`,
    tip: rate >= 0.3 ? 'Excellent : ta capacité dépasse 30 %. Programme un virement automatique pour la sécuriser.' : "Vise 30 % : chaque tranche de 10 € économisée par mois améliore ce critère.",
  })

  // 2. Épargne de précaution
  const essential = essentialMonthlySpend(data)
  const months = essential > 0 ? bal.safety / essential : 0
  const targetMonths = data.settings.emergencyMonths || 6
  const s2 = clamp(months / targetMonths, 0, 1) * 25
  parts.push({
    key: 'safety', label: 'Épargne de précaution', score: Math.round(s2), max: 25,
    detail: `Ton épargne couvre ${months.toFixed(1).replace('.', ',')} mois de dépenses essentielles (objectif : ${targetMonths} mois).`,
    tip: months >= targetMonths ? 'Ton matelas de sécurité est constitué : tu peux orienter ton épargne vers tes projets.' : `Il te manque environ ${Math.round(Math.max(0, targetMonths * essential - bal.safety))} € pour atteindre ${targetMonths} mois.`,
  })

  // 3. Respect des budgets (mois en cours + mois précédent)
  const mk = monthKey(ref)
  const cur = allBudgetStatus(data, ref, mk)
  const prev = allBudgetStatus(data, ref, shiftMonth(mk, -1)).filter((s) => s.budget.startMonth <= shiftMonth(mk, -1))
  const all = [...cur, ...prev]
  const okShare = all.length ? all.filter((s) => s.state !== 'over').length / all.length : 1
  const watchPenalty = cur.filter((s) => s.state === 'watch').length * 2
  const s3 = clamp(okShare * 20 - watchPenalty, 0, 20)
  parts.push({
    key: 'budgets', label: 'Maîtrise des budgets', score: Math.round(s3), max: 20,
    detail: all.length ? `${all.filter((s) => s.state !== 'over').length} budget(s) sur ${all.length} respecté(s) ce mois-ci et le mois dernier.` : 'Aucun budget défini pour le moment.',
    tip: cur.some((s) => s.state !== 'ok') ? 'Certains budgets avancent vite : consulte la page Budgets pour ajuster ton rythme.' : 'Tes budgets sont tenus, continue ainsi.',
  })

  // 4. Endettement
  const debtPay = sum(activeRecurrings(data, 'expense').filter((r) => r.debtAccountId || data.categories.find((c) => c.id === r.categoryId)?.name === 'Crédits').map(monthlyEquivalent))
  const ratio = plan.income > 0 ? debtPay / plan.income : 0
  const s4 = clamp(1 - ratio / 0.33, 0, 1) * 15
  parts.push({
    key: 'debt', label: 'Endettement', score: Math.round(s4), max: 15,
    detail: `Tes remboursements représentent ${Math.round(ratio * 100)} % de tes revenus (seuil d'alerte : 33 %).`,
    tip: ratio < 0.1 ? 'Endettement faible : situation saine.' : 'Évite tout nouveau crédit tant que ce taux dépasse 10–15 %.',
  })

  // 5. Stabilité et anticipation des revenus
  const incomes = activeRecurrings(data, 'income')
  const unemployment = incomes.filter((r) => r.incomeType === 'chomage')
  let s5 = 15
  let detail5 = 'Tes revenus sont réguliers.'
  let tip5 = 'Garde un œil sur ton épargne de précaution.'
  if (incomes.length === 0) {
    s5 = 4; detail5 = 'Aucun revenu récurrent renseigné.'; tip5 = 'Ajoute tes revenus pour obtenir des prévisions fiables.'
  } else if (unemployment.length) {
    const end = unemployment.map((r) => r.endDate).filter(Boolean).sort()[0]
    if (!end) {
      s5 = 7; detail5 = "Tes revenus reposent sur l'allocation chômage, dont la date de fin n'est pas renseignée."
      tip5 = 'Renseigne la date de fin de tes droits (espace France Travail) pour anticiper.'
    } else {
      const m = monthsBetween(ref, end)
      const coverage = months
      s5 = m > 9 ? 12 : coverage >= 3 ? 10 : m > 3 ? 7 : 3
      detail5 = `Ton allocation chômage prend fin dans environ ${Math.max(0, Math.round(m))} mois.`
      tip5 = coverage >= 3 ? 'Ton épargne te laisse une marge confortable pour la transition.' : 'Renforce ton épargne de sécurité avant la fin de tes droits.'
    }
  }
  parts.push({ key: 'stability', label: 'Stabilité des revenus', score: s5, max: 15, detail: detail5, tip: tip5 })

  const score = Math.round(parts.reduce((a, p) => a + p.score, 0))
  const label = score >= 80 ? 'Excellente' : score >= 65 ? 'Solide' : score >= 50 ? 'Correcte' : score >= 35 ? 'Fragile' : 'À surveiller'
  return { score, label, parts }
}

// ============================================================
// Répartition conseillée des revenus
// ============================================================

export function proposeAllocation(data: AppData, ref: DateStr = today()) {
  const plan = monthlyPlan(data)
  const bal = balancesSummary(data, ref)
  const income = plan.income
  const free = Math.max(0, income - plan.fixed)
  const situation = data.settings.livingSituation
  const essential = essentialMonthlySpend(data)
  const safetyTarget = essential * (data.settings.emergencyMonths || 6)
  const safetyGap = Math.max(0, safetyTarget - bal.safety)
  const unemployment = activeRecurrings(data, 'income').some((r) => r.incomeType === 'chomage')

  // Part d'épargne visée : plus élevée sans loyer, et renforcée si les revenus sont temporaires
  let savingsShare = situation === 'parents' ? 0.4 : situation === 'locataire' ? 0.2 : 0.25
  if (unemployment) savingsShare += 0.05
  let savings = round2(Math.min(free * 0.75, income * savingsShare))
  const living = round2(plan.other + plan.budgets)
  if (free - savings < living) savings = round2(Math.max(0, free - living))
  const fun = round2(Math.max(0, free - savings - living))
  const safetyPart = round2(safetyGap > 0 ? savings * 0.6 : 0)
  const projectsPart = round2(savings - safetyPart)

  const rationale: string[] = []
  if (situation === 'parents') rationale.push("Tu n'as pas de loyer : c'est le moment idéal pour épargner fortement.")
  if (unemployment) rationale.push("Tes revenus actuels sont temporaires : une part est réservée à la sécurité.")
  if (safetyGap > 0) rationale.push(`Il manque ${Math.round(safetyGap)} € à ton épargne de précaution (${data.settings.emergencyMonths} mois de dépenses essentielles).`)
  else rationale.push('Ton épargne de précaution est complète : tout va vers tes projets.')

  return {
    income,
    items: [
      { key: 'fixed', label: 'Charges fixes', amount: plan.fixed, color: '#94a3b8' },
      { key: 'living', label: 'Vie courante (budgets + autres)', amount: living, color: '#60a5fa' },
      { key: 'safety', label: 'Épargne de sécurité', amount: safetyPart, color: '#34d399' },
      { key: 'projects', label: 'Projets', amount: projectsPart, color: '#fbbf24' },
      { key: 'fun', label: 'Marge libre', amount: fun, color: '#f472b6' },
    ],
    savings,
    rationale,
  }
}

// ============================================================
// Gamification : journées sans dépense, records
// ============================================================

/** Journée sans dépense : aucune dépense hors prélèvements automatiques */
export function noSpendDays(data: AppData, from: DateStr, to: DateStr) {
  const spendDays = new Set(data.transactions.filter((t) => !t.deleted && t.kind === 'expense' && !t.recurringId).map((t) => t.date))
  return eachDay(from, to).filter((d) => !spendDays.has(d))
}

export function noSpendStreak(data: AppData, ref: DateStr = today()) {
  const spendDays = new Set(data.transactions.filter((t) => !t.deleted && t.kind === 'expense' && !t.recurringId).map((t) => t.date))
  const firstUse = data.settings.onboarded ? (alive(data.accounts)[0]?.createdAt.slice(0, 10) ?? ref) : ref
  let streak = 0
  let d = spendDays.has(ref) ? addDays(ref, -1) : ref
  while (d >= firstUse && !spendDays.has(d) && streak < 400) { streak++; d = addDays(d, -1) }
  // meilleur record
  let best = 0, cur = 0
  for (const day of eachDay(firstUse, ref)) {
    if (spendDays.has(day)) cur = 0
    else { cur++; best = Math.max(best, cur) }
  }
  return { streak, best }
}

export function monthlySeries(data: AppData, months = 12, ref: DateStr = today()) {
  const mk = monthKey(ref)
  const out = []
  const all = alive(data.accounts)
  for (let i = months - 1; i >= 0; i--) {
    const m = shiftMonth(mk, -i)
    const txs = monthTx(data, m)
    const end = m === mk ? ref : monthEnd(m + '-01')
    const nw = sum(all.filter((a) => a.includeInNetWorth).map((a) => accountBalance(data, a, end)))
    const sv = sum(all.filter(isSavings).map((a) => accountBalance(data, a, end)))
    out.push({ mk: m, income: incomeOf(txs), expenses: expensesOf(txs), saved: netSavings(data, txs), netWorth: nw, savings: sv })
  }
  return out
}

export function records(data: AppData, ref: DateStr = today()) {
  const series = monthlySeries(data, 24, ref).filter((m) => m.income > 0 || m.expenses > 0)
  const done = series.filter((m) => m.mk < monthKey(ref))
  const bestSaving = [...series].sort((a, b) => b.saved - a.saved)[0]
  const lowestSpend = [...done].sort((a, b) => a.expenses - b.expenses)[0]
  const streak = noSpendStreak(data, ref)
  return { bestSaving, lowestSpend, streak }
}

/** Prévision du solde disponible au jour le jour jusqu'à la fin du mois */
export function forecastSeries(data: AppData, ref: DateStr = today()) {
  const ov = monthOverview(data, ref)
  const end = monthEnd(ref)
  const days = eachDay(ref, end)
  const perDayVar = ov.variableRemaining / Math.max(1, days.length)
  const pend = new Map<string, number>()
  for (const p of ov.pending) {
    if (p.date < ref) continue
    const v = p.recurring.kind === 'income' ? p.amount : -p.amount
    pend.set(p.date, (pend.get(p.date) ?? 0) + v)
  }
  // les échéances en retard sont comptées aujourd'hui
  for (const p of ov.pending.filter((x) => x.date < ref)) {
    const v = p.recurring.kind === 'income' ? p.amount : -p.amount
    pend.set(ref, (pend.get(ref) ?? 0) + v)
  }
  let cur = ov.liquid
  return days.map((d, i) => {
    if (i > 0) cur -= perDayVar
    cur += pend.get(d) ?? 0
    return { date: d, value: round2(cur) }
  })
}
