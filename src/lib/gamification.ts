import type { AppData, Challenge, DateStr } from './types'
import { alive, goalStats, healthScore, isReimbursement, monthOverview, netSavings, noSpendDays, noSpendStreak, spendValue, txInRange, allBudgetStatus } from './finance'
import { addDays, diffDays, monthKey, shiftMonth, startOfWeek, sum, today } from './utils'

export interface ChallengeProgress { value: number; target: number; pct: number; status: 'active' | 'done' | 'failed'; label: string }

export function challengeProgress(data: AppData, c: Challenge, ref: DateStr = today()): ChallengeProgress {
  const end = c.endDate < ref ? c.endDate : ref
  const txs = txInRange(data, c.startDate, end)
  const over = ref > c.endDate
  let value = 0
  let status: ChallengeProgress['status'] = 'active'
  let label = ''
  switch (c.type) {
    case 'no_spend_days': {
      // les jours en cours ne comptent qu'une fois terminés
      const last = end === ref ? addDays(ref, -1) : end
      value = last >= c.startDate ? noSpendDays(data, c.startDate, last).length : 0
      if (value >= c.target) status = 'done'
      else if (over) status = 'failed'
      else {
        const remainingDays = diffDays(ref, c.endDate) + 1
        if (value + remainingDays < c.target) status = 'failed'
      }
      label = `${value} / ${c.target} jours`
      break
    }
    case 'category_pause': {
      value = sum(txs.filter((t) => (t.kind === 'expense' || isReimbursement(t)) && t.categoryId === c.categoryId).map(spendValue))
      status = value > 0 ? 'failed' : over ? 'done' : 'active'
      const total = diffDays(c.startDate, c.endDate) + 1
      const elapsed = Math.min(total, diffDays(c.startDate, ref) + 1)
      label = value > 0 ? 'Défi raté, retente ta chance !' : `${elapsed} / ${total} jours tenus`
      return { value: elapsed, target: total, pct: elapsed / total, status, label }
    }
    case 'save_amount': {
      value = netSavings(data, txs)
      status = value >= c.target ? 'done' : over ? 'failed' : 'active'
      label = `${Math.round(value)} / ${c.target} € épargnés`
      break
    }
    case 'spend_cap': {
      value = Math.max(0, sum(txs.filter((t) => (t.kind === 'expense' || isReimbursement(t)) && !t.recurringId && (!c.categoryId || t.categoryId === c.categoryId)).map(spendValue)))
      status = value > c.target ? 'failed' : over ? 'done' : 'active'
      label = `${Math.round(value)} / ${c.target} € dépensés`
      return { value, target: c.target, pct: Math.min(1, value / c.target), status, label }
    }
    default:
      label = ''
  }
  return { value, target: c.target, pct: c.target ? Math.min(1, value / c.target) : 0, status, label }
}

export function challengeTemplates(data: AppData, ref: DateStr = today()) {
  const ws = startOfWeek(ref)
  const we = addDays(ws, 6)
  const me = (() => { const m = monthKey(ref); return addDays(shiftMonth(m, 1) + '-01', -1) })()
  const ov = monthOverview(data, ref)
  const resto = data.categories.find((c) => c.name === 'Restaurants')
  const weekCap = Math.max(20, Math.round((ov.dailyBudget * 7) / 5) * 5)
  return [
    { type: 'no_spend_days' as const, title: '3 journées sans dépense', description: 'Cette semaine, tiens 3 journées sans aucune dépense (hors prélèvements).', startDate: ws, endDate: we, target: 3, icon: 'Leaf' },
    { type: 'no_spend_days' as const, title: '10 jours sans dépense ce mois', description: 'Accumule 10 journées sans dépense d’ici la fin du mois.', startDate: ref, endDate: me, target: 10, icon: 'Flame' },
    { type: 'spend_cap' as const, title: `Semaine à moins de ${weekCap} €`, description: 'Objectif hebdomadaire : limite tes dépenses variables de la semaine.', startDate: ws, endDate: we, target: weekCap, icon: 'Target' },
    { type: 'save_amount' as const, title: 'Épargner 100 € ce mois-ci', description: 'Vire au moins 100 € vers ton épargne avant la fin du mois.', startDate: monthKey(ref) + '-01', endDate: me, target: 100, icon: 'PiggyBank' },
    ...(resto ? [{ type: 'category_pause' as const, title: 'Une semaine sans restaurant', description: 'Cuisine maison pendant 7 jours : ton budget te dira merci !', startDate: ref, endDate: addDays(ref, 6), target: 7, categoryId: resto.id, icon: 'CakeSlice' }] : []),
  ]
}

export interface Achievement { id: string; title: string; description: string; icon: string; unlocked: boolean; progress?: number }

export function achievements(data: AppData, ref: DateStr = today()): Achievement[] {
  const txs = alive(data.transactions)
  const streak = noSpendStreak(data, ref)
  const goals = alive(data.goals)
  const reached = goals.filter((g) => g.achievedAt || goalStats(data, g, ref).achieved).length
  const h = healthScore(data, ref)
  const prev = shiftMonth(monthKey(ref), -1)
  const prevBudgets = allBudgetStatus(data, ref, prev).filter((s) => s.budget.startMonth <= prev)
  const savedEver = netSavings(data, txs)
  const challengesDone = alive(data.challenges).filter((c) => c.completedAt).length
  const logDays = new Set(txs.filter((t) => !t.recurringId).map((t) => t.createdAt.slice(0, 10))).size
  return [
    { id: 'first', title: 'Premier pas', description: 'Enregistrer ta première dépense', icon: 'Sparkles', unlocked: txs.some((t) => !t.recurringId), progress: Math.min(1, txs.filter((t) => !t.recurringId).length) },
    { id: 'log7', title: 'Assidu', description: 'Noter tes dépenses 7 jours différents', icon: 'NotebookPen', unlocked: logDays >= 7, progress: Math.min(1, logDays / 7) },
    { id: 'nsd3', title: 'Sobriété', description: '3 jours d’affilée sans dépense', icon: 'Leaf', unlocked: streak.best >= 3, progress: Math.min(1, streak.best / 3) },
    { id: 'nsd7', title: 'Zen', description: '7 jours d’affilée sans dépense', icon: 'Mountain', unlocked: streak.best >= 7, progress: Math.min(1, streak.best / 7) },
    { id: 'save100', title: 'Tirelire', description: 'Mettre 100 € de côté', icon: 'PiggyBank', unlocked: savedEver >= 100, progress: Math.min(1, savedEver / 100) },
    { id: 'save1000', title: 'Matelas', description: 'Mettre 1 000 € de côté', icon: 'ShieldCheck', unlocked: savedEver >= 1000, progress: Math.min(1, savedEver / 1000) },
    { id: 'budget', title: 'Maître du budget', description: 'Tenir tous tes budgets un mois complet', icon: 'Gauge', unlocked: prevBudgets.length > 0 && prevBudgets.every((s) => s.state !== 'over') },
    { id: 'goal', title: 'Objectif atteint', description: 'Atteindre un objectif d’épargne', icon: 'Trophy', unlocked: reached > 0 },
    { id: 'challenge', title: 'Challenger', description: 'Réussir 3 défis', icon: 'Medal', unlocked: challengesDone >= 3, progress: Math.min(1, challengesDone / 3) },
    { id: 'score', title: 'En pleine forme', description: 'Score de santé financière ≥ 75', icon: 'HeartPulse', unlocked: h.score >= 75, progress: Math.min(1, h.score / 75) },
  ]
}
