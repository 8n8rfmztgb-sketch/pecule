import { todayAllowance } from './copilot'
// Coach financier local : règles de calcul déterministes, gratuites et hors ligne.
// Chaque conseil est justifié par les données de l'utilisateur.

import type { AppData, DateStr } from './types'
import {
  activeRecurrings, allBudgetStatus, alive, balancesSummary, detectRecurringCandidates, essentialMonthlySpend,
  expensesOf, goalStats, healthScore, incomeOf, monthOverview, monthTx, monthlyPlan, netSavings, noSpendDays,
  pendingOccurrences, proposeAllocation, spentByCategory, subscriptions, txInRange, unusualExpenses,
} from './finance'
import { roundUp } from './extras'
import { projection, reliability, satisfactionCandidates, wishStats } from './copilot'
import { addDays, addMonths, diffDays, fmt, fmtDate, monthKey, monthName, monthsBetween, normalize, pct, round2, shiftMonth, startOfWeek, sum, today } from './utils'

export type Severity = 'success' | 'info' | 'warning' | 'danger'

export interface Insight {
  id: string
  severity: Severity
  icon: string
  title: string
  body: string
  /** Lien interne vers l'écran concerné */
  action?: { label: string; to: string }
  /** Gain potentiel annuel en euros, si pertinent */
  impact?: number
  source: 'local'
}

const catName = (data: AppData, id?: string) => data.categories.find((c) => c.id === id)?.name ?? 'Sans catégorie'

export function generateInsights(data: AppData, ref: DateStr = today()): Insight[] {
  const out: Insight[] = []
  const ov = monthOverview(data, ref)
  const plan = monthlyPlan(data)
  const bal = balancesSummary(data, ref)
  const elapsed = ov.day / ov.dim

  // --- Budgets : rythme de consommation
  for (const s of ov.statuses) {
    if (s.state === 'over') {
      out.push({ id: 'bo-' + s.budget.id, severity: 'danger', icon: 'TriangleAlert', title: `Budget ${s.label} dépassé`, body: `Tu as dépensé ${fmt(s.spent)} pour un budget de ${fmt(s.effective)} (${fmt(-s.remaining)} de plus). Pas de panique : compense en levant le pied sur une autre catégorie d'ici la fin du mois.`, action: { label: 'Voir le budget', to: '/budgets' }, source: 'local' })
    } else if (s.pct >= 0.25 && s.pct > elapsed + 0.2) {
      out.push({ id: 'bp-' + s.budget.id, severity: 'warning', icon: 'Gauge', title: `Rythme rapide : ${s.label}`, body: `Tu as déjà utilisé ${pct(s.pct)} de ton budget ${s.label.toLowerCase()} alors que nous sommes seulement au jour ${ov.day} du mois (${pct(elapsed)} écoulé). Il te reste ${fmt(s.perDay)} par jour pour tenir.`, action: { label: 'Ajuster', to: '/budgets' }, source: 'local' })
    }
  }

  // --- Économies potentielles sur les dépenses évitables
  const prev3 = [1, 2, 3].map((i) => monthTx(data, shiftMonth(ov.mk, -i)))
  const hasHistory = prev3.some((m) => m.length > 0)
  const avoidable = alive(data.categories).filter((c) => c.kind === 'expense' && !c.essential)
  if (hasHistory) {
    const avgByCat = new Map<string, number>()
    for (const c of avoidable) {
      const v = prev3.map((txs) => spentByCategory(txs).get(c.id) ?? 0)
      const months = prev3.filter((m) => m.length > 0).length || 1
      avgByCat.set(c.id, sum(v) / months)
    }
    const top = [...avgByCat.entries()].filter(([, v]) => v >= 40).sort((a, b) => b[1] - a[1])[0]
    if (top) {
      const cut = Math.max(10, Math.round((top[1] * 0.2) / 5) * 5)
      out.push({ id: 'save-' + top[0], severity: 'info', icon: 'PiggyBank', title: 'Économie possible', body: `Tu dépenses en moyenne ${fmt(top[1])} par mois en ${catName(data, top[0]).toLowerCase()}. En réduisant cette catégorie de ${cut} €, tu pourrais économiser ${fmt(cut * 12, { decimals: false })} par an.`, impact: cut * 12, action: { label: 'Créer un budget', to: '/budgets' }, source: 'local' })
    }
  } else if (plan.budgets > 0) {
    const b = alive(data.budgets).sort((a, b) => b.amount - a.amount)[0]
    const label = b.subcategory || catName(data, b.categoryId)
    out.push({ id: 'save-plan', severity: 'info', icon: 'PiggyBank', title: 'Petit geste, gros effet', body: `En réduisant ton budget ${label.toLowerCase()} de 20 € par mois, tu économiserais 240 € par an — soit ${Math.round((240 / Math.max(1, plan.income)) * 100)} % d'un mois de revenus.`, impact: 240, source: 'local' })
  }

  // --- Comparaison avec le mois précédent
  if (ov.hasPrev && ov.prevExpensesToDate > 0 && ov.day >= 5) {
    if (ov.expensesDelta <= -0.05) out.push({ id: 'cmp-down', severity: 'success', icon: 'TrendingDown', title: 'Dépenses en baisse', body: `Tes dépenses sont moins importantes que le mois dernier à la même date : ${fmt(ov.expensesDone)} contre ${fmt(ov.prevExpensesToDate)} (${pct(ov.expensesDelta)}). Bravo !`, source: 'local' })
    else if (ov.expensesDelta >= 0.15) out.push({ id: 'cmp-up', severity: 'warning', icon: 'TrendingUp', title: 'Dépenses en hausse', body: `Tu as dépensé ${fmt(ov.expensesDone - ov.prevExpensesToDate)} de plus que le mois dernier à la même date (+${pct(ov.expensesDelta)}).`, action: { label: 'Analyser', to: '/stats' }, source: 'local' })
  }

  // --- Prélèvements à venir
  const soon = pendingOccurrences(data, ref, addDays(ref, 3), ref).filter((p) => p.recurring.kind === 'expense')
  if (soon.length) {
    const total = sum(soon.map((p) => p.amount))
    out.push({ id: 'bills-' + soon.map((s) => s.recurring.id + s.date).join(''), severity: 'info', icon: 'CalendarClock', title: 'Prélèvement à venir', body: `Attention, ${soon.length > 1 ? `${soon.length} prélèvements sont prévus` : `un prélèvement est prévu`} prochainement : ${soon.map((p) => `${p.recurring.name} (${fmt(p.amount)}, ${fmtDate(p.date, 'day')})`).join(', ')}. Total : ${fmt(total)}.`, action: { label: 'Calendrier', to: '/calendrier' }, source: 'local' })
  }

  // --- Solde prévisionnel
  if (ov.forecastEnd < 0) out.push({ id: 'fc-neg', severity: 'danger', icon: 'TriangleAlert', title: 'Risque de découvert', body: `Au rythme actuel, ton solde disponible pourrait finir le mois à ${fmt(ov.forecastEnd)}. Limite tes dépenses à ${fmt(ov.dailyBudget)} par jour ou reporte un achat non urgent.`, source: 'local' })

  // --- Revenus qui vont diminuer (fin de l'allocation chômage)
  const ending = activeRecurrings(data, 'income').filter((r) => r.endDate && monthsBetween(ref, r.endDate) <= 6 && r.endDate >= ref)
  for (const r of ending) {
    const months = Math.max(0, Math.round(monthsBetween(ref, r.endDate!)))
    const ess = essentialMonthlySpend(data)
    const cover = ess > 0 ? bal.savings / ess : 0
    out.push({ id: 'end-' + r.id, severity: cover >= 3 ? 'info' : 'warning', icon: 'Hourglass', title: 'Tes revenus vont bientôt diminuer', body: `${r.name} prend fin le ${fmtDate(r.endDate!)} (dans ${months} mois). Ton épargne couvre ${cover.toFixed(1).replace('.', ',')} mois de dépenses essentielles. ${cover >= 3 ? 'Tu es bien préparé, garde le cap.' : 'Il serait préférable de renforcer ton épargne de sécurité dès maintenant.'}`, action: { label: 'Simuler', to: '/simulateur' }, source: 'local' })
  }
  const unemp = activeRecurrings(data, 'income').filter((r) => r.incomeType === 'chomage' && !r.endDate)
  if (unemp.length) out.push({ id: 'end-unknown', severity: 'info', icon: 'CalendarSearch', title: 'Date de fin de tes droits ?', body: `Renseigne la date de fin de ton allocation chômage : je pourrai anticiper la baisse de revenus et ajuster ton épargne de sécurité en conséquence.`, action: { label: 'Renseigner', to: '/revenus' }, source: 'local' })

  // --- Objectifs : accélération possible
  for (const g of alive(data.goals).filter((g) => !g.archived && !g.achievedAt)) {
    const st = goalStats(data, g, ref)
    if (st.achieved) {
      out.push({ id: 'goal-done-' + g.id, severity: 'success', icon: 'PartyPopper', title: `Objectif « ${g.name} » atteint !`, body: `Félicitations, tu as réuni ${fmt(st.saved)}. Tu peux l'archiver et lancer ton prochain projet.`, action: { label: 'Voir', to: '/epargne' }, source: 'local' })
      continue
    }
    if (g.monthlyPlan > 0 && Number.isFinite(st.monthsToGo) && st.monthsToGo > 3) {
      const extra = Math.max(20, Math.round((g.monthlyPlan * 0.25) / 10) * 10)
      const faster = Math.ceil(st.remaining / (g.monthlyPlan + extra))
      const gain = st.monthsToGo - faster
      if (gain >= 1) out.push({ id: 'goal-fast-' + g.id, severity: 'info', icon: 'Rocket', title: `Accélérer « ${g.name} »`, body: `Ton objectif pourrait être atteint ${gain === 1 ? 'un mois' : `${gain} mois`} plus tôt en augmentant ton épargne mensuelle de ${extra} € (${fmt(g.monthlyPlan + extra)} au lieu de ${fmt(g.monthlyPlan)}).`, action: { label: 'Simuler', to: '/epargne' }, source: 'local' })
    }
    if (!st.onTrack && st.monthlyNeeded) out.push({ id: 'goal-late-' + g.id, severity: 'warning', icon: 'Target', title: `« ${g.name} » en retard`, body: `Pour tenir ta date (${fmtDate(g.targetDate!)}), il faudrait épargner ${fmt(st.monthlyNeeded)} par mois, contre ${fmt(st.pace)} prévus.`, action: { label: 'Ajuster', to: '/epargne' }, source: 'local' })
  }

  // --- Épargne du mois
  if (ov.incomeReceived > 0 && ov.savedThisMonth < ov.savingsTarget && ov.day >= 3) {
    out.push({ id: 'save-month', severity: 'info', icon: 'HandCoins', title: 'Mets ton épargne à l\'abri', body: `Tes revenus sont arrivés : vire dès maintenant ${fmt(ov.savingsLeftToDo)} vers ton épargne pour atteindre ton objectif de ${fmt(ov.savingsTarget)} ce mois-ci. Épargner en début de mois est la méthode la plus efficace.`, action: { label: 'Épargner', to: '/epargne' }, source: 'local' })
  } else if (ov.savedThisMonth >= ov.savingsTarget && ov.savingsTarget > 0) {
    out.push({ id: 'save-ok', severity: 'success', icon: 'BadgeCheck', title: "Objectif d'épargne du mois atteint", body: `Tu as mis ${fmt(ov.savedThisMonth)} de côté ce mois-ci. Excellent réflexe !`, source: 'local' })
  }

  // --- Dépenses inhabituelles
  for (const u of unusualExpenses(data, ref).slice(0, 2)) {
    out.push({ id: 'unusual-' + u.tx.id, severity: 'warning', icon: 'Radar', title: 'Dépense inhabituelle', body: u.typical > 0 ? `« ${u.tx.description || catName(data, u.tx.categoryId)} » : ${fmt(u.tx.amount)}, soit ${u.ratio.toFixed(1).replace('.', ',')}× ta dépense habituelle en ${catName(data, u.tx.categoryId).toLowerCase()} (${fmt(u.typical)}).` : `« ${u.tx.description || catName(data, u.tx.categoryId)} » : ${fmt(u.tx.amount)}. Dépense importante à vérifier.`, action: { label: 'Voir', to: '/transactions' }, source: 'local' })
  }

  // --- Abonnements
  const subs = subscriptions(data, ref)
  const forgotten = subs.filter((s) => s.forgotten)
  if (forgotten.length) out.push({ id: 'subs-forgot', severity: 'warning', icon: 'Repeat', title: 'Abonnements à vérifier', body: `${forgotten.map((s) => s.recurring.name).join(', ')} : ${fmt(sum(forgotten.map((s) => s.annual)))} par an. Les utilises-tu encore vraiment ?`, action: { label: 'Passer en revue', to: '/abonnements' }, impact: sum(forgotten.map((s) => s.annual)), source: 'local' })
  const cands = detectRecurringCandidates(data, ref)
  if (cands.length) out.push({ id: 'subs-detect', severity: 'info', icon: 'ScanSearch', title: 'Abonnement détecté', body: `« ${cands[0].label} » (${fmt(cands[0].amount)}) revient chaque mois. Ajoute-le à tes abonnements pour l'anticiper.`, action: { label: 'Ajouter', to: '/abonnements' }, source: 'local' })

  // --- Autres dépenses non renseignées
  if (ov.day >= 10 && ov.unbudgetedSpent < ov.otherEst * 0.2 && data.transactions.filter((t) => !t.deleted && t.date >= ov.mk + '-01').length < 5) {
    out.push({ id: 'log-more', severity: 'info', icon: 'NotebookPen', title: 'Pense à noter tes dépenses', body: `Peu de dépenses enregistrées ce mois-ci. Pour des prévisions fiables, j'utilise une estimation de ${fmt(ov.otherEst)} d'autres dépenses mensuelles : ajuste-la dans les réglages si besoin.`, action: { label: 'Ajouter', to: '/?ajout=depense' }, source: 'local' })
  }

  // --- Journées sans dépense
  const nsd = noSpendDays(data, addDays(ref, -6), addDays(ref, -1)).length
  if (nsd >= 3 && data.transactions.length > 0) out.push({ id: 'nsd-' + startOfWeek(ref), severity: 'success', icon: 'Leaf', title: `${nsd} journées sans dépense`, body: `Sur les 6 derniers jours, tu as tenu ${nsd} journées sans aucune dépense. Belle discipline !`, source: 'local' })

  const order: Record<Severity, number> = { danger: 0, warning: 1, info: 2, success: 3 }
  // Règles personnelles (suggestions uniquement)
  const rules = data.settings.rules ?? {}
  if (rules.saveOnIncomePct && ov.incomeReceived > 0) {
    const want = round2(ov.incomeReceived * rules.saveOnIncomePct / 100)
    const left = round2(want - Math.max(0, ov.savedThisMonth))
    if (left >= 5) out.push({ id: `rule-save-${ov.mk}`, severity: 'info', icon: 'PiggyBank', title: `Ta règle : ${rules.saveOnIncomePct} % de côté`, body: `Tes revenus du mois (${fmt(ov.incomeReceived)}) sont arrivés. Ta règle propose ${fmt(want)} d’épargne : il reste ${fmt(left)} à mettre de côté.`, action: { label: 'Épargner', to: '/epargne' }, source: 'local' })
  }
  if (rules.sundaySplit && new Date(ref + 'T12:00:00').getDay() === 0 && ov.dailyBudget > 0) {
    const spare = round2(ov.dailyBudget * 0.3)
    out.push({ id: `rule-sunday-${ref}`, severity: 'info', icon: 'Coins', title: 'Ta règle du dimanche', body: `Tu es dans les clous : tu pourrais mettre ${fmt(spare)} de côté aujourd’hui sans toucher à ton budget de la semaine.`, action: { label: 'Mettre de côté', to: '/epargne' }, source: 'local' })
  }

  // Copilote : découvert prévu, envies à décider, achats à noter, pointage
  if (data.settings.onboarded) {
    const proj = projection(data, ref, 60)
    if (proj.firstNegative && !out.some((i) => i.id === 'fc-neg')) {
      out.push({ id: `od-${proj.firstNegative.date}`, severity: 'danger', icon: 'CloudLightning', title: 'Découvert prévu', body: `Si rien ne change, ton solde passerait à découvert vers le ${fmtDate(proj.firstNegative.date, 'day')}. Regarde la météo financière sur l’accueil.`, action: { label: 'Voir', to: '/' }, source: 'local' })
    }
    const w = wishStats(data)
    if (w.ready.length) out.push({ id: `wish-${w.ready.map((x) => x.id).join('')}`, severity: 'info', icon: 'Star', title: 'Ta liste d’envies attend', body: `${w.ready.length} envie${w.ready.length > 1 ? 's ont' : ' a'} fini son délai de réflexion. Toujours envie ?`, action: { label: 'Décider', to: '/envies' }, source: 'local' })
    const sat = satisfactionCandidates(data, ref)
    if (sat.length) out.push({ id: `sat-${sat[0].id}`, severity: 'info', icon: 'ThumbsUp', title: 'Content de tes achats ?', body: `${sat[0].description || 'Ton achat'} du ${fmtDate(sat[0].date, 'day')} : utile ou regretté ? Un geste suffit.`, action: { label: 'Répondre', to: '/assistant' }, source: 'local' })
    const rel = reliability(data, ref)
    if (rel.reconciledDaysAgo > 14 && data.transactions.some((t) => !t.deleted)) out.push({ id: `rec-${startOfWeek(ref)}`, severity: 'info', icon: 'ShieldCheck', title: 'Un petit pointage ?', body: 'Compare tes soldes avec ta banque (1 minute) : tes prévisions seront plus justes.', action: { label: 'Pointer', to: '/' }, source: 'local' })
  }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}

// ============================================================
// Bilans hebdomadaire et mensuel
// ============================================================

export function weeklyReport(data: AppData, ref: DateStr = today()) {
  const end = addDays(startOfWeek(ref), -1)
  const start = addDays(end, -6)
  const txs = txInRange(data, start, end)
  const prev = txInRange(data, addDays(start, -7), addDays(start, -1))
  const exp = expensesOf(txs)
  const prevExp = expensesOf(prev)
  const byCat = [...spentByCategory(txs).entries()].sort((a, b) => b[1] - a[1])
  const nsd = noSpendDays(data, start, end).length
  const saved = netSavings(data, txs)
  const ru = roundUp(txs)
  const lines = [
    `Dépenses : ${fmt(exp)}${prevExp > 0 ? ` (${exp <= prevExp ? '−' : '+'}${fmt(Math.abs(exp - prevExp))} vs semaine précédente)` : ''}`,
    byCat[0] ? `Premier poste : ${catName(data, byCat[0][0])} (${fmt(byCat[0][1])})` : 'Aucune dépense enregistrée',
    `${nsd} journée(s) sans dépense`,
    saved > 0 ? `${fmt(saved)} mis de côté` : 'Aucun virement vers l’épargne',
    ...(ru.total > 0 ? [`En arrondissant tes ${ru.count} dépenses à l’euro supérieur, tu aurais épargné ${fmt(ru.total)} (≈ ${fmt(ru.yearly, { decimals: false })} par an)`] : []),
  ]
  return { start, end, expenses: exp, prevExpenses: prevExp, byCat, noSpend: nsd, saved, roundUp: ru, lines, title: `Bilan de la semaine du ${fmtDate(start, 'day')} au ${fmtDate(end, 'day')}` }
}

export function monthlyReport(data: AppData, mk: string) {
  const txs = monthTx(data, mk)
  const prev = monthTx(data, shiftMonth(mk, -1))
  const income = incomeOf(txs)
  const expenses = expensesOf(txs)
  const saved = netSavings(data, txs)
  const rate = income > 0 ? (income - expenses) / income : 0
  const byCat = [...spentByCategory(txs).entries()].sort((a, b) => b[1] - a[1])
  const statuses = allBudgetStatus(data, mk + '-28', mk)
  const kept = statuses.filter((s) => s.state !== 'over').length
  const lines = [
    `Revenus : ${fmt(income)} · Dépenses : ${fmt(expenses)}`,
    `Solde du mois : ${fmt(income - expenses, { sign: true })} · Taux d’épargne : ${pct(rate)}`,
    `Épargne versée : ${fmt(saved)}`,
    statuses.length ? `Budgets tenus : ${kept}/${statuses.length}` : 'Aucun budget défini',
    byCat[0] ? `Premier poste : ${catName(data, byCat[0][0])} (${fmt(byCat[0][1])})` : '',
    prev.length ? `Dépenses vs mois précédent : ${expenses <= expensesOf(prev) ? 'en baisse' : 'en hausse'} (${fmt(expenses - expensesOf(prev), { sign: true })})` : '',
  ].filter(Boolean)
  return { mk, income, expenses, saved, rate, byCat, kept, total: statuses.length, lines, title: `Bilan de ${monthName(mk)}` }
}

// ============================================================
// Questions-réponses locales (sans IA) : reconnaissance d'intentions
// ============================================================

type Intent = { keys: string[]; answer: (data: AppData, ref: DateStr, q: string) => string }

const INTENTS: Intent[] = [
  {
    keys: ['combien puis', 'depenser aujourd', 'par jour', 'budget jour', 'reste a vivre', 'reste-t-il', 'il me reste'],
    answer: (d, ref) => {
      const ov = monthOverview(d, ref)
      return `Ce mois-ci, ton reste à vivre est de ${fmt(ov.resteAVivre)} après tes dépenses et les prélèvements à venir. En gardant ${fmt(ov.savingsLeftToDo)} pour ton épargne, tu peux dépenser environ **${fmt(ov.dailyBudget)} par jour** pendant les ${ov.daysLeft} jours restants.`
    },
  },
  {
    keys: ['solde', 'fin du mois', 'fin de mois', 'prevision', 'finir le mois'],
    answer: (d, ref) => {
      const ov = monthOverview(d, ref)
      return `Ton solde disponible est de ${fmt(ov.liquid)}. Je prévois **${fmt(ov.forecastEnd)}** en fin de mois (revenus attendus ${fmt(ov.incomeExpected)}, prélèvements ${fmt(ov.billsRemaining)}, dépenses courantes estimées ${fmt(ov.variableRemaining)}), soit ${fmt(ov.forecastAfterSavings)} après ton épargne prévue.`
    },
  },
  {
    keys: ['ou va', 'ou part', 'plus depense', 'categorie', 'poste', 'repartition'],
    answer: (d, ref) => {
      const txs = monthTx(d, monthKey(ref))
      const by = [...spentByCategory(txs).entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
      if (!by.length) return "Je n'ai encore aucune dépense ce mois-ci. Ajoute-les au fil de l'eau et je te dirai où part ton argent."
      const tot = expensesOf(txs)
      return `Ce mois-ci, tes principaux postes sont : ${by.map(([c, v]) => `${catName(d, c)} ${fmt(v)} (${Math.round((v / tot) * 100)} %)`).join(', ')}.`
    },
  },
  {
    keys: ['abonnement', 'netflix', 'spotify', 'icloud'],
    answer: (d, ref) => {
      const s = subscriptions(d, ref)
      if (!s.length) return "Tu n'as aucun abonnement enregistré."
      return `Tu as ${s.length} abonnement(s) pour ${fmt(sum(s.map((x) => x.monthly)))} par mois, soit **${fmt(sum(s.map((x) => x.annual)))} par an** : ${s.map((x) => `${x.recurring.name} (${fmt(x.monthly)})`).join(', ')}.`
    },
  },
  {
    keys: ['epargne', 'epargner', 'mettre de cote', 'economiser', 'combien economiser'],
    answer: (d, ref) => {
      const a = proposeAllocation(d, ref)
      const plan = monthlyPlan(d)
      return `Avec ${fmt(plan.income)} de revenus et ${fmt(plan.fixed)} de charges fixes, je te conseille d'épargner environ **${fmt(a.savings)} par mois** (${fmt(a.items[2].amount)} pour la sécurité, ${fmt(a.items[3].amount)} pour tes projets). Sur un an, cela représente ${fmt(a.savings * 12, { decimals: false })}. ${a.rationale[0]}`
    },
  },
  {
    keys: ['chomage', 'allocation', 'fin de mes droits', 'plus de revenus', 'sans revenu', 'combien de temps', 'tenir'],
    answer: (d, ref) => {
      const bal = balancesSummary(d, ref)
      const ess = essentialMonthlySpend(d)
      const months = ess > 0 ? (bal.savings + Math.max(0, bal.liquid)) / ess : 0
      const unemp = activeRecurrings(d, 'income').find((r) => r.incomeType === 'chomage')
      return `Sans aucun revenu, ton argent disponible et ton épargne (${fmt(bal.savings + Math.max(0, bal.liquid))}) couvriraient environ **${months.toFixed(1).replace('.', ',')} mois** de dépenses essentielles (${fmt(ess)}/mois). ${unemp?.endDate ? `Ton allocation se termine le ${fmtDate(unemp.endDate)}.` : 'Renseigne la date de fin de ton allocation pour une projection précise.'} Le simulateur « Autonomie » te permet de tester d'autres hypothèses.`
    },
  },
  {
    keys: ['objectif', 'voiture', 'vacances', 'patisserie', 'entreprise', 'projet'],
    answer: (d, ref, q) => {
      const goals = alive(d.goals).filter((g) => !g.archived)
      if (!goals.length) return "Tu n'as pas encore d'objectif. Crée-en un dans l'onglet Épargne."
      const nq = normalize(q)
      const g = goals.find((x) => normalize(x.name).split(' ').some((w) => w.length > 4 && nq.includes(w))) ?? goals[0]
      const st = goalStats(d, g, ref)
      return `« ${g.name} » : ${fmt(st.saved)} sur ${fmt(g.target)} (${pct(st.pct)}). Au rythme de ${fmt(st.pace)} par mois, tu l'atteindras ${st.estimatedDate ? `vers ${monthName(st.estimatedDate.slice(0, 7))}` : 'quand tu auras défini un versement mensuel'}.${st.monthlyNeeded ? ` Pour tenir ta date, il faut ${fmt(st.monthlyNeeded)} par mois.` : ''}`
    },
  },
  {
    keys: ['acheter', 'achat', 'me permettre', 'puis-je', 'puis je'],
    answer: (d, ref, q) => {
      const m = q.replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)/)
      const ov = monthOverview(d, ref)
      const bal = balancesSummary(d, ref)
      if (!m) return `Indique-moi le prix, par exemple « Puis-je acheter un vélo à 400 € ? ». Tu peux aussi utiliser le simulateur d'achat.`
      const price = parseFloat(m[1].replace(',', '.'))
      if (price <= ov.forecastAfterSavings) return `Oui : après cet achat de ${fmt(price)}, ton solde prévu en fin de mois resterait positif (${fmt(ov.forecastAfterSavings - price)}) sans toucher à ton épargne prévue.`
      const gap = round2(price - Math.max(0, ov.forecastAfterSavings))
      if (price <= ov.forecastEnd) return `Pour un achat de ${fmt(price)}, c'est possible mais serré : il faudrait réduire de ${fmt(gap)} l'épargne prévue ce mois-ci. Si l'achat n'est pas urgent, attendre le mois prochain te permettrait de le financer sans toucher à ton épargne.`
      if (price <= ov.forecastEnd + bal.savings * 0.3) return `Pour un achat de ${fmt(price)}, il faudrait puiser environ ${fmt(price - Math.max(0, ov.forecastEnd))} dans ton épargne. Si l'achat n'est pas urgent, le reporter de ${Math.ceil(price / Math.max(50, ov.savingsTarget))} mois te permettrait de le financer sans effort.`
      return `Je te le déconseille pour l'instant : ${fmt(price)} dépasse ta marge du mois (${fmt(Math.max(0, ov.forecastAfterSavings))}) et entamerait fortement ton épargne. En mettant ${fmt(Math.max(50, ov.savingsTarget))} de côté par mois, tu pourrais l'acheter dans ${Math.ceil(price / Math.max(50, ov.savingsTarget))} mois.`
    },
  },
  {
    keys: ['score', 'sante', 'note', 'comment je m en sors', 'bilan'],
    answer: (d, ref) => {
      const h = healthScore(d, ref)
      const weakest = [...h.parts].sort((a, b) => a.score / a.max - b.score / b.max)[0]
      return `Ton score de santé financière est de **${h.score}/100 (${h.label.toLowerCase()})**. Ton point le plus faible : ${weakest.label.toLowerCase()} — ${weakest.tip}`
    },
  },
  {
    keys: ['credit', 'pret', 'emprunt', 'dette'],
    answer: (d) => {
      const plan = monthlyPlan(d)
      const debt = sum(activeRecurrings(d, 'expense').filter((r) => d.categories.find((c) => c.id === r.categoryId)?.name === 'Crédits').map((r) => r.amount))
      return `Tes remboursements actuels s'élèvent à ${fmt(debt)} par mois, soit ${Math.round((debt / Math.max(1, plan.income)) * 100)} % de tes revenus. Avant un nouveau crédit, teste son impact dans le simulateur (onglet « Crédit ») : au-delà de 33 % d'endettement, les banques refusent généralement.`
    },
  },
]

export function answerLocally(q: string, data: AppData, ref: DateStr = today()): string {
  const nq = normalize(q)
  let best: Intent | undefined
  let bestScore = 0
  for (const it of INTENTS) {
    const s = it.keys.reduce((acc, k) => acc + (nq.includes(k) ? k.length : 0), 0)
    if (s > bestScore) { bestScore = s; best = it }
  }
  if (best) return best.answer(data, ref, q)
  const ins = generateInsights(data, ref)[0]
  return `Je n'ai pas compris précisément ta question, mais voici ce que je retiens de ta situation : ${ins ? ins.body : 'tout est sous contrôle pour le moment.'}\n\nTu peux me demander par exemple : « Combien puis-je dépenser par jour ? », « Où part mon argent ? », « Puis-je acheter un vélo à 300 € ? », « Combien de temps puis-je tenir sans revenus ? ».`
}

/** Résumé compact (sans données personnelles identifiantes) envoyé à l'IA facultative */
export function financialSummaryForAI(data: AppData, ref: DateStr = today()) {
  const share = data.settings.aiShare ?? { names: false, profile: false }
  // Sans accord pour les noms, chaque libellé est remplacé par un nom générique
  let n = 0
  const nm = (label: string, generic: string) => (share.names ? label : `${generic} ${++n}`)
  const ov = monthOverview(data, ref)
  const plan = monthlyPlan(data)
  const bal = balancesSummary(data, ref)
  const h = healthScore(data, ref)
  const prev = [1, 2, 3].map((i) => {
    const m = shiftMonth(ov.mk, -i)
    const t = monthTx(data, m)
    return { mois: m, revenus: incomeOf(t), depenses: expensesOf(t), epargne: netSavings(data, t) }
  })
  return {
    date: ref,
    situation: share.profile ? { age: data.settings.age, logement: data.settings.livingSituation, projets: data.settings.projects } : 'non partagée',
    plan_mensuel: plan,
    mois_en_cours: {
      revenus_recus: ov.incomeReceived, revenus_attendus: ov.incomeExpected, depenses: ov.expensesDone,
      prelevements_a_venir: ov.billsRemaining, reste_a_vivre: ov.resteAVivre, budget_par_jour: ov.dailyBudget,
      solde_fin_mois_prevu: ov.forecastEnd, epargne_du_mois: ov.savedThisMonth,
    },
    aujourd_hui: (() => { const a = todayAllowance(data, ref); return { peut_depenser: a.allowance, budget_par_jour: a.budgetPerDay, tresorerie_par_jour: a.cashPerDay, limite_par: a.limitedBy === 'cash' ? 'la trésorerie' : 'le budget', argent_reserve_coffres: a.cash.reserved, jours_avant_prochain_revenu: a.cash.days } })(),
    soldes: { disponible: bal.liquid, epargne: bal.savings, dettes: bal.debts, patrimoine_net: bal.netWorth },
    budgets: ov.statuses.map((s) => ({ nom: nm(s.label, 'Budget'), budget: s.effective, depense: s.spent, etat: s.state })),
    objectifs: alive(data.goals).filter((g) => !g.archived).map((g) => { const st = goalStats(data, g, ref); return { nom: nm(g.name, 'Objectif'), cible: g.target, epargne: st.saved, date_cible: g.targetDate, mensuel: g.monthlyPlan } }),
    revenus_recurrents: activeRecurrings(data, 'income').map((r) => ({ nom: nm(r.name, 'Revenu'), montant: r.amount, fin: r.endDate })),
    charges_fixes: activeRecurrings(data, 'expense').map((r) => ({ nom: nm(r.name, 'Charge'), montant: r.amount })),
    mois_precedents: prev,
    score: { valeur: h.score, criteres: h.parts.map((p) => ({ critere: p.label, note: `${p.score}/${p.max}` })) },
  }
}

export { round2, addMonths, diffDays }
