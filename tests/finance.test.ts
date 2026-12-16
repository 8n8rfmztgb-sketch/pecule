import { describe, expect, it } from 'vitest'
import { buildExampleData as buildInitialData, buildInitialData as buildStart } from '../src/lib/defaults'
import {
  accountBalance, budgetStatus, dueAutoPosts, expensesOf, goalStats, healthScore, monthOverview, monthTx,
  monthlyEquivalent, monthlyPlan, netSavings, occurrences, pendingOccurrences, transactionFromOccurrence, proposeAllocation,
} from '../src/lib/finance'
import { computeAlerts, inQuietHours } from '../src/lib/alerts'
import { answerLocally, generateInsights } from '../src/lib/coach'
import { buildImportRows, parseCsv } from '../src/lib/csv'
import { mergeData } from '../src/lib/merge'
import { addMonths, nowIso, parseAmount, uid } from '../src/lib/utils'
import type { AppData, Recurring, Transaction } from '../src/lib/types'

const tx = (d: AppData, t: Partial<Transaction>): Transaction => {
  const x = { id: uid(), createdAt: nowIso(), updatedAt: nowIso(), kind: 'expense', amount: 0, date: '2026-12-15', accountId: d.accounts[0].id, description: '', ...t } as Transaction
  d.transactions.push(x)
  return x
}

describe('situation initiale', () => {
  const d = buildInitialData({ checking: 500 })
  it('reprend exactement les montants fournis', () => {
    const plan = monthlyPlan(d, '2026-12')
    expect(plan.income).toBe(844.8)
    expect(plan.fixed).toBe(74.98)
    expect(plan.budgets).toBe(130)
    expect(plan.committed).toBe(204.98)
    expect(plan.leftBeforeOther).toBe(639.82)
    // les autres dépenses ne sont pas supposées nulles
    expect(plan.other).toBeGreaterThan(0)
    expect(plan.left).toBe(539.82)
  })
})

describe('récurrences', () => {
  const r = { id: 'r', active: true, frequency: 'monthly', startDate: '2026-01-31', amount: 10 } as Recurring
  it('gère les fins de mois', () => {
    expect(occurrences(r, '2026-02-01', '2026-04-30')).toEqual(['2026-02-28', '2026-03-31', '2026-04-30'])
  })
  it('respecte la date de fin', () => {
    expect(occurrences({ ...r, endDate: '2026-03-15' }, '2026-01-01', '2026-12-31')).toEqual(['2026-01-31', '2026-02-28'])
  })
  it('hebdomadaire et annuel', () => {
    expect(occurrences({ ...r, frequency: 'weekly', startDate: '2026-12-01' }, '2026-12-10', '2026-12-31')).toEqual(['2026-12-15', '2026-12-22', '2026-12-29'])
    expect(monthlyEquivalent({ amount: 120, frequency: 'yearly' })).toBe(10)
    expect(monthlyEquivalent({ amount: 10, frequency: 'weekly' })).toBe(43.33)
  })
})

describe('soldes et transferts', () => {
  it("le solde saisi inclut les opérations antérieures à sa date", () => {
    const d = buildInitialData({ checking: 1000 })
    const acc = d.accounts[0]
    acc.balanceDate = '2026-12-10'
    tx(d, { amount: 50, date: '2026-12-05' }) // déjà inclus
    tx(d, { amount: 20, date: '2026-12-12' })
    expect(accountBalance(d, acc, '2026-12-15')).toBe(980)
    expect(accountBalance(d, acc, '2026-12-04')).toBe(1050)
  })
  it('une dépense du jour saisie après le solde le réduit', () => {
    const d = buildInitialData({ checking: 500 })
    const acc = d.accounts[0]
    acc.balanceDate = '2026-12-15'
    acc.balanceSetAt = '2026-12-15T09:00:00.000Z'
    tx(d, { amount: 40, date: '2026-12-15', createdAt: '2026-12-15T08:00:00.000Z' }) // avant la saisie : déjà incluse
    tx(d, { amount: 25, date: '2026-12-15', createdAt: '2026-12-15T10:00:00.000Z' })
    expect(accountBalance(d, acc, '2026-12-15')).toBe(475)
  })
  it("un virement vers l'épargne n'est pas compté comme une dépense", () => {
    const d = buildInitialData({ checking: 1000 })
    const [courant, livret] = d.accounts
    courant.balanceDate = livret.balanceDate = '2026-11-30'
    tx(d, { kind: 'transfer', amount: 200, accountId: courant.id, toAccountId: livret.id, date: '2026-12-02' })
    tx(d, { amount: 30, date: '2026-12-03' })
    const txs = monthTx(d, '2026-12')
    expect(expensesOf(txs)).toBe(30)
    expect(netSavings(d, txs)).toBe(200)
    expect(accountBalance(d, courant, '2026-12-15')).toBe(770)
    expect(accountBalance(d, livret, '2026-12-15')).toBe(200)
  })
  it('remboursement de crédit : réduit la dette', () => {
    const d = buildInitialData({ checking: 1000, creditRemaining: 1000 })
    const credit = d.accounts.find((a) => a.type === 'credit')!
    credit.balanceDate = d.accounts[0].balanceDate = '2026-11-30'
    tx(d, { amount: 54, debtAccountId: credit.id, date: '2026-12-10' })
    expect(accountBalance(d, credit, '2026-12-15')).toBe(-946)
  })
  it('pas d’erreurs d’arrondi', () => {
    const d = buildInitialData({ checking: 0.1 })
    d.accounts[0].balanceDate = '2026-11-30'
    for (let i = 0; i < 10; i++) tx(d, { kind: 'income', amount: 0.1, date: '2026-12-01' })
    expect(accountBalance(d, d.accounts[0], '2026-12-15')).toBe(1.1)
  })
})

describe('budgets', () => {
  it('pourcentage, rythme et sous-catégorie', () => {
    const d = buildInitialData()
    const sport = d.categories.find((c) => c.name === 'Sport')!
    const padel = d.budgets.find((b) => b.subcategory === 'Padel')!
    tx(d, { amount: 30, categoryId: sport.id, subcategory: 'Padel', date: '2026-12-03' })
    tx(d, { amount: 100, categoryId: sport.id, subcategory: 'Salle de sport', date: '2026-12-04' })
    const s = budgetStatus(d, padel, '2026-12-15')
    expect(s.spent).toBe(30)
    expect(s.remaining).toBe(30)
    expect(s.pct).toBe(0.5)
    expect(s.perDay).toBeCloseTo(30 / 17, 2)
  })
  it('report du budget non utilisé', () => {
    const d = buildInitialData()
    const b = d.budgets[0]
    b.rollover = true
    b.startMonth = '2026-11'
    const resto = d.categories.find((c) => c.name === 'Restaurants')!
    tx(d, { amount: 50, categoryId: resto.id, date: '2026-11-10' })
    expect(budgetStatus(d, b, '2026-12-15').effective).toBe(90)
  })
})

describe('vue du mois', () => {
  it('reste à vivre et prévision', () => {
    const d = buildInitialData({ checking: 300 })
    d.accounts.forEach((a) => (a.balanceDate = '2026-11-30'))
    d.recurrings.forEach((r) => (r.startDate = '2026-12-' + r.startDate.slice(8)))
    // prélèvements passés enregistrés automatiquement
    for (const p of dueAutoPosts(d, '2026-12-15')) tx(d, transactionFromOccurrence(p.recurring, p.date))
    const ov = monthOverview(d, '2026-12-15')
    // Free (5) + Crédit (10) prélevés, iCloud (20) à venir, allocation (3) non confirmée
    expect(ov.expensesDone).toBe(73.99)
    expect(ov.billsRemaining).toBe(0.99)
    expect(ov.incomeExpected).toBe(844.8)
    expect(ov.resteAVivre).toBe(round(844.8 - 73.99 - 0.99))
    expect(ov.forecastEnd).toBeLessThan(ov.liquid + 844.8)
    expect(ov.dailyBudget).toBeGreaterThan(0)
  })
})

const round = (n: number) => Math.round(n * 100) / 100

describe('objectifs', () => {
  it('épargné, restant, mensualité nécessaire', () => {
    const d = buildInitialData({ livretA: 500 })
    const g = d.goals[0]
    g.target = 2000
    g.monthlyPlan = 250
    g.targetDate = addMonths('2026-12-15', 6)
    tx(d, { kind: 'transfer', amount: 250, accountId: d.accounts[0].id, toAccountId: g.accountId, goalId: g.id, date: '2026-12-02' })
    const st = goalStats(d, g, '2026-12-15')
    expect(st.saved).toBe(750)
    expect(st.remaining).toBe(1250)
    expect(st.monthsToGo).toBe(5)
    expect(st.monthlyNeeded).toBeCloseTo(208.33, 1)
    expect(st.onTrack).toBe(true)
  })
})

describe('coach, score et alertes', () => {
  const d = buildInitialData({ checking: 50 })
  d.settings.onboarded = true
  it('score borné et expliqué', () => {
    const h = healthScore(d, '2026-12-15')
    expect(h.score).toBeGreaterThanOrEqual(0)
    expect(h.score).toBeLessThanOrEqual(100)
    expect(h.parts).toHaveLength(5)
  })
  it('répartition cohérente avec les revenus', () => {
    const a = proposeAllocation(d, '2026-12-15')
    const total = a.items.reduce((s, i) => s + i.amount, 0)
    expect(total).toBeLessThanOrEqual(a.income + 0.01)
  })
  it('génère des conseils et répond aux questions', () => {
    expect(generateInsights(d, '2026-12-15').length).toBeGreaterThan(0)
    expect(answerLocally('Combien puis-je dépenser par jour ?', d, '2026-12-15')).toContain('par jour')
    expect(answerLocally('Puis-je acheter un vélo à 300 € ?', d, '2026-12-15')).toMatch(/300/)
  })
  it('alerte solde faible, silence pendant les heures calmes', () => {
    expect(computeAlerts(d, { date: '2026-12-15', hour: 12 }).some((a) => a.type === 'low_balance')).toBe(true)
    expect(computeAlerts(d, { date: '2026-12-15', hour: 23 })).toHaveLength(0)
    expect(inQuietHours(7, 22, 8)).toBe(true)
    expect(inQuietHours(9, 22, 8)).toBe(false)
  })
})

describe('import CSV', () => {
  it('format banque française avec doublons', () => {
    const d = buildInitialData()
    const csv = 'Date;Libellé;Montant\n03/12/2026;CB CARREFOUR MARKET;-45,20\n03/12/2026;CB CARREFOUR MARKET;-45,20\n05/12/2026;PRLV FREE MOBILE;-19,99\n02/12/2026;VIR FRANCE TRAVAIL ARE;844,80'
    const p = parseCsv(csv)
    const rows = buildImportRows(p, p.mapping, d, d.accounts[0].id)
    expect(rows).toHaveLength(4)
    expect(rows[0].amount).toBe(45.2)
    expect(rows[0].kind).toBe('expense')
    expect(rows[1].duplicate).toBe(true)
    expect(d.categories.find((c) => c.id === rows[0].categoryId)?.name).toBe('Courses')
    expect(rows[3].categoryId).toBe('inc-chomage')
  })
  it('colonnes débit / crédit', () => {
    const d = buildInitialData()
    const p = parseCsv('Date,Libelle,Debit,Credit\n2026-12-01,Spotify,9.99,\n2026-12-02,Remboursement,,20.00')
    const rows = buildImportRows(p, p.mapping, d, d.accounts[0].id)
    expect(rows.map((r) => [r.kind, r.amount])).toEqual([['expense', 9.99], ['income', 20]])
  })
  it('montants français', () => {
    expect(parseAmount('1 234,56 €')).toBe(1234.56)
    expect(parseAmount('-1.234,5')).toBe(-1234.5)
    expect(parseAmount('12.5')).toBe(12.5)
  })
})

describe('synchronisation', () => {
  it('la modification la plus récente gagne, suppressions propagées', () => {
    const a = buildInitialData()
    const b = structuredClone(a)
    const t = { id: 'x', createdAt: '2026-01-01', updatedAt: '2026-12-01T10:00:00Z', kind: 'expense', amount: 10, date: '2026-12-01', accountId: a.accounts[0].id, description: 'A' } as Transaction
    a.transactions.push(t)
    b.transactions.push({ ...t, amount: 12, updatedAt: '2026-12-01T11:00:00Z' })
    expect(mergeData(a, b).transactions.find((x) => x.id === 'x')!.amount).toBe(12)
    b.transactions = [{ ...t, deleted: true, updatedAt: '2026-12-02T00:00:00Z' }]
    expect(mergeData(a, b).transactions.find((x) => x.id === 'x')!.deleted).toBe(true)
  })
  it('les échéances déjà postées ne sont plus en attente', () => {
    const d = buildInitialData()
    const r = d.recurrings[1]
    const date = occurrences(r, r.startDate, r.startDate)[0]
    tx(d, transactionFromOccurrence(r, date))
    expect(pendingOccurrences(d, date, date).some((p) => p.recurring.id === r.id)).toBe(false)
  })
})

import { transferAdvice } from '../src/lib/advisor'
describe('conseiller de virement', () => {
  it('propose le LEP non plein plutôt que le Livret A', () => {
    const d = buildInitialData({ checking: 500 })
    const t = new Date().toISOString()
    d.accounts.push({ id: 'lep', createdAt: t, updatedAt: t, name: 'LEP', type: 'lep', initialBalance: 1000, balanceDate: '2026-12-01', color: '#000', includeInNetWorth: true, ceiling: 10000 })
    const livretA = d.accounts.find((a) => a.type === 'livret_a')!
    const adv = transferAdvice(d, livretA.id, 100)!
    expect(adv.suggestAccountId).toBe('lep')
  })
  it('calcule le gain quand les taux sont connus, et respecte le plafond', () => {
    const d = buildInitialData({ checking: 500 })
    const t = new Date().toISOString()
    const livretA = d.accounts.find((a) => a.type === 'livret_a')!
    livretA.rate = 2
    d.accounts.push({ id: 'lep', createdAt: t, updatedAt: t, name: 'LEP', type: 'lep', initialBalance: 9950, balanceDate: '2026-12-01', color: '#000', includeInNetWorth: true, ceiling: 10000, rate: 3 })
    const adv = transferAdvice(d, livretA.id, 100)!
    expect(adv.suggestAccountId).toBe('lep')
    expect(adv.gain).toBe(0.5) // 50 € de place × 1 point
    d.accounts[d.accounts.length - 1].initialBalance = 10000
    expect(transferAdvice(d, livretA.id, 100)?.suggestAccountId).toBeUndefined()
  })
})

import { compareThreeMonths, isCompulsiveCandidate, keyDates, milestoneReached, monthGauge, monthJournal, roundUp, tightPlan, timeCost, yearWrapped } from '../src/lib/extras'
describe('nouvelles fonctions', () => {
  it('arrondi : somme des centimes jusqu’à l’euro supérieur', () => {
    const r = roundUp([{ kind: 'expense', amount: 3.4 }, { kind: 'expense', amount: 10 }, { kind: 'expense', amount: 0.99 }, { kind: 'income', amount: 5.5 }] as any)
    expect(r.total).toBe(0.61)
    expect(r.count).toBe(3)
  })
  it('frise : vert au rythme, rouge en avance', () => {
    const d = buildInitialData({ checking: 500 })
    const resto = d.categories.find((c) => c.name === 'Restaurants')!
    expect(monthGauge(d, '2026-12-15').status).toBe('good')
    tx(d, { amount: 400, categoryId: resto.id, date: '2026-12-10' })
    const g = monthGauge(d, '2026-12-15')
    expect(g.status).toBe('bad')
    expect(g.spentPct).toBeGreaterThan(g.elapsed)
  })
  it('mode serré : actif quand le solde prévu est négatif', () => {
    const d = buildInitialData({ checking: -300 })
    d.accounts.forEach((a) => (a.balanceDate = '2026-11-30'))
    expect(tightPlan(d, '2026-12-15').active).toBe(true)
    const ok = buildInitialData({ checking: 3000 })
    expect(tightPlan(ok, '2026-12-15').active).toBe(false)
  })
  it('coût en temps et achat impulsif', () => {
    const d = buildInitialData()
    const shop = d.categories.find((c) => c.name === 'Shopping')!
    const courses = d.categories.find((c) => c.name === 'Courses')!
    expect(isCompulsiveCandidate(d, { kind: 'expense', amount: 60, categoryId: shop.id } as any)).toBe(true)
    expect(isCompulsiveCandidate(d, { kind: 'expense', amount: 60, categoryId: courses.id } as any)).toBe(false)
    expect(isCompulsiveCandidate(d, { kind: 'expense', amount: 5, categoryId: courses.id, impulse: true } as any)).toBe(true)
    expect(timeCost(d, 56.32)!.days).toBeCloseTo(2, 1)
  })
  it('paliers : initialisation silencieuse puis nouveau palier', () => {
    const d = buildInitialData({ livretA: 600 })
    const first = milestoneReached(d, '2026-12-15')
    expect(first.init).toEqual([250, 500])
    d.settings.milestonesSeen = first.init
    d.accounts.find((a) => a.type === 'livret_a')!.initialBalance = 1100
    expect(milestoneReached(d, '2026-12-15').fresh).toBe(1000)
  })
  it('dates clés, journal, bilan annuel et comparateur', () => {
    const d = buildInitialData({ checking: 500 })
    d.recurrings[0].endDate = '2027-03-31'
    const k = keyDates(d, '2026-12-15')
    expect(k.some((x) => x.label.startsWith('Fin'))).toBe(true)
    expect(k.some((x) => x.date === '2027-02-01')).toBe(true)
    tx(d, { amount: 30, categoryId: d.categories[0].id, date: '2026-12-05', description: 'Pizzeria' })
    expect(monthJournal(d, '2026-12')).toMatch(/Décembre 2026/)
    expect(yearWrapped(d, 2026, '2026-12-15').expenses).toBe(30)
    expect(compareThreeMonths(d, '2026-12-15').expenses.now).toBe(30)
  })
})

describe('démarrage d’un nouvel utilisateur', () => {
  it('tout est à zéro, rien n’est prérempli', () => {
    const d = buildStart()
    expect(d.transactions).toHaveLength(0)
    expect(d.recurrings).toHaveLength(0)
    expect(d.budgets).toHaveLength(0)
    expect(d.goals).toHaveLength(0)
    expect(d.settings.quickAdds).toHaveLength(0)
    expect(d.settings.otherExpensesEstimate).toBe(0)
    expect(d.accounts).toHaveLength(1)
    expect(dueAutoPosts(d, '2026-12-15')).toHaveLength(0)
  })
  it('revenu facultatif saisi au démarrage', () => {
    const d = buildStart({ incomeType: 'salaire', incomeAmount: 1600, incomeDay: 28, checking: 250 })
    expect(d.recurrings[0].amount).toBe(1600)
    expect(d.recurrings[0].autoPost).toBe(false)
  })
})

import { splitAmounts } from '../src/lib/shared'
describe('dépenses partagées', () => {
  it('partage équitable au centime près', () => {
    expect(splitAmounts(40, 4)).toEqual({ myShare: 10, others: [10, 10, 10], each: 10 })
    const s = splitAmounts(10, 3)
    expect(s.myShare + s.others.reduce((a, b) => a + b, 0)).toBeCloseTo(10, 2)
  })
  it('un remboursement diminue la dépense et le budget, pas les revenus', () => {
    const d = buildInitialData({ checking: 500 })
    d.accounts.forEach((a) => (a.balanceDate = '2026-11-30'))
    const sport = d.categories.find((c) => c.name === 'Sport')!
    const padel = tx(d, { amount: 40, categoryId: sport.id, subcategory: 'Padel', date: '2026-12-10', shared: { participants: 4, myShare: 10 } })
    for (let i = 0; i < 3; i++) tx(d, { kind: 'income', amount: 10, categoryId: sport.id, subcategory: 'Padel', date: '2026-12-12', reimbursesTxId: padel.id })
    const txs = monthTx(d, '2026-12')
    expect(expensesOf(txs)).toBe(10)
    expect(txs.filter((t) => t.kind === 'income' && !t.reimbursesTxId)).toHaveLength(0)
    const b = d.budgets.find((x) => x.subcategory === 'Padel')!
    expect(budgetStatus(d, b, '2026-12-15').spent).toBe(10)
    expect(accountBalance(d, d.accounts[0], '2026-12-15')).toBe(490)
    expect(monthOverview(d, '2026-12-15').incomeReceived).toBe(0)
  })
})

import { sharedPlan } from '../src/lib/shared'
describe('dépense partagée modifiée', () => {
  it('nouveau montant : ceux qui ont payé gardent leur montant', () => {
    const p = sharedPlan(50, [
      { key: 'a', name: 'Lucas', settled: true, paid: 10 },
      { key: 'b', name: 'Inès', settled: false, paid: 0 },
      { key: 'c', name: 'Max', settled: false, paid: 0 },
    ])
    expect(p.n).toBe(4)
    expect(p.amounts).toEqual([10, 12.5, 12.5])
    expect(p.myShare).toBe(15)
    expect(p.pending).toBe(25)
  })
  it('ajout et retrait de personnes', () => {
    expect(sharedPlan(40, [{ key: 'a', name: 'A', settled: false, paid: 0 }]).myShare).toBe(20)
    expect(sharedPlan(40, []).myShare).toBe(40)
  })
})

import { useStore } from '../src/lib/store'
import { settleIou as settle2, unsettleIou, createSharedIous as create2, iousForTx as ious2 } from '../src/lib/shared'
import { expensesOf as exp2 } from '../src/lib/finance'
describe('annuler un remboursement reçu', () => {
  it('remet la personne en attente et retire le remboursement', () => {
    useStore.setState({ data: buildInitialData() as any })
    const st = useStore.getState()
    const acc = st.data!.accounts.find((a) => !a.deleted)!
    const id = st.addTx({ kind: 'expense', amount: 40, date: '2026-12-10', accountId: acc.id, categoryId: st.data!.categories.find((c) => c.kind === 'expense')!.id, description: 'Padel test', paymentMethod: 'carte' } as any)
    const tx = useStore.getState().data!.transactions.find((t) => t.id === id)!
    create2(tx, 4, ['A', 'B', 'C'], 'Padel test')
    const iou = ious2(useStore.getState().data!, id)[0]
    settle2(useStore.getState().data!, iou)
    const after = useStore.getState().data!
    const back = after.transactions.filter((t) => t.reimbursesTxId === id && !t.deleted)
    expect(back.length).toBe(1)
    unsettleIou(iou.id)
    const d = useStore.getState().data!
    expect(d.ious.find((i) => i.id === iou.id)!.settledAt).toBeUndefined()
    expect(d.transactions.filter((t) => t.reimbursesTxId === id && !t.deleted).length).toBe(0)
  })
})

describe('supprimer un remboursement annule le « Reçu »', () => {
  const setup = () => {
    useStore.setState({ data: buildInitialData() as any })
    const st = useStore.getState()
    const acc = st.data!.accounts.find((a) => !a.deleted)!
    const id = st.addTx({ kind: 'expense', amount: 76, date: '2026-12-15', accountId: acc.id, categoryId: st.data!.categories.find((c) => c.kind === 'expense')!.id, description: 'Padel', paymentMethod: 'carte' } as any)
    create2(useStore.getState().data!.transactions.find((t) => t.id === id)!, 4, ['Dorian', 'Flav', 'Nathan'], 'Padel')
    return { id, acc }
  }
  it('lien direct : suppression puis annulation', () => {
    const { id } = setup()
    const nathan = ious2(useStore.getState().data!, id).find((i) => i.person === 'Nathan')!
    settle2(useStore.getState().data!, nathan)
    const back = useStore.getState().data!.transactions.find((t) => t.reimbursesTxId === id && !t.deleted)!
    useStore.getState().remove('transactions', back.id)
    expect(useStore.getState().data!.ious.find((i) => i.id === nathan.id)!.settledAt).toBeUndefined()
    useStore.getState().restore('transactions', back.id)
    expect(useStore.getState().data!.ious.find((i) => i.id === nathan.id)!.settledAt).toBeTruthy()
  })
  it('ancienne saisie à la main nommée « Dorian »', () => {
    const { id, acc } = setup()
    const st = useStore.getState()
    const dorian = ious2(st.data!, id).find((i) => i.person === 'Dorian')!
    st.upsert('ious', { ...dorian, settledAt: new Date().toISOString() })
    const r = st.addTx({ kind: 'income', amount: 19, date: '2026-12-15', accountId: acc.id, description: 'Dorian', reimbursesTxId: id, paymentMethod: 'virement' } as any)
    useStore.getState().remove('transactions', r)
    expect(useStore.getState().data!.ious.find((i) => i.id === dorian.id)!.settledAt).toBeUndefined()
  })
})

import { autoPostId, netExpense, unusualExpenses } from '../src/lib/finance'
describe('lot 1 : prélèvements automatiques', () => {
  it('un prélèvement automatique supprimé ne revient pas', () => {
    useStore.setState({ data: buildInitialData() as any })
    const st = useStore.getState()
    const acc = st.data!.accounts.find((a) => !a.deleted)!
    const ref = new Date().toISOString().slice(0, 10)
    st.upsert('recurrings', { name: 'Abonnement', kind: 'expense', amount: 10, frequency: 'monthly', startDate: ref, accountId: acc.id, autoPost: true, active: true } as any)
    useStore.getState().runAutoPost()
    const r = useStore.getState().data!.recurrings.find((x) => x.name === 'Abonnement')!
    const tx = useStore.getState().data!.transactions.find((t) => t.id === autoPostId(r.id, ref))!
    expect(tx).toBeTruthy()
    useStore.getState().remove('transactions', tx.id)
    expect(useStore.getState().runAutoPost()).toBe(0)
    expect(dueAutoPosts(useStore.getState().data!, ref).length).toBe(0)
    // deux appareils : même identifiant, donc une seule ligne après fusion
    expect(useStore.getState().data!.transactions.filter((t) => t.recurringId === r.id).length).toBe(1)
  })
  it('montant net d\'une dépense partagée', () => {
    useStore.setState({ data: buildInitialData() as any })
    const st = useStore.getState()
    const acc = st.data!.accounts.find((a) => !a.deleted)!
    const id = st.addTx({ kind: 'expense', amount: 76, date: '2026-12-15', accountId: acc.id, description: 'Padel', paymentMethod: 'carte' } as any)
    create2(useStore.getState().data!.transactions.find((t) => t.id === id)!, 4, ['A', 'B', 'C'], 'Padel')
    for (const i of ious2(useStore.getState().data!, id)) settle2(useStore.getState().data!, i)
    expect(netExpense(useStore.getState().data!, useStore.getState().data!.transactions.find((t) => t.id === id)!)).toBe(19)
    expect(unusualExpenses(useStore.getState().data!, '2026-12-16').some((u) => u.tx.id === id)).toBe(false)
  })
})

import { mergeSettings } from '../src/lib/merge'
import { buildRestored } from '../src/lib/backups'
import { hashPin, verifyPin } from '../src/lib/lock'
import { sha256 } from '../src/lib/utils'
describe('lot 2 : protection des données', () => {
  it('réglages fusionnés un par un', () => {
    const base = buildInitialData().settings
    const a = { ...base, theme: 'dark', updatedAt: '2026-12-10T10:00:00Z', fieldUpdatedAt: { theme: '2026-12-10T10:00:00Z' } } as any
    const b = { ...base, style: 'pastel', updatedAt: '2026-12-11T10:00:00Z', fieldUpdatedAt: { style: '2026-12-11T10:00:00Z' } } as any
    const m = mergeSettings(a, b)
    expect(m.theme).toBe('dark')
    expect(m.style).toBe('pastel')
  })
  it('le propriétaire est conservé à la fusion', () => {
    const a = { ...buildInitialData(), ownerId: 'u1' } as any
    expect(mergeData(a, buildInitialData() as any).ownerId).toBe('u1')
  })
  it('une restauration l\'emporte à la synchronisation et retire ce qui a été ajouté après', () => {
    useStore.setState({ data: buildInitialData() as any })
    const snap = JSON.parse(JSON.stringify(useStore.getState().data))
    const acc = snap.accounts.find((a: any) => !a.deleted)
    const id = useStore.getState().addTx({ kind: 'expense', amount: 50, date: '2026-12-16', accountId: acc.id, paymentMethod: 'carte' } as any)
    const cur = useStore.getState().data!
    const restored = buildRestored(cur, snap, '2030-01-01T00:00:00.000Z')
    expect(restored.transactions.find((t) => t.id === id)!.deleted).toBe(true)
    // fusion avec la copie distante (= état courant) : la restauration gagne
    const merged = mergeData(cur, restored)
    expect(merged.transactions.find((t) => t.id === id)!.deleted).toBe(true)
    expect(merged.transactions.filter((t) => !t.deleted).length).toBe(snap.transactions.filter((t: any) => !t.deleted).length)
  })
  it('code : nouveau format salé et ancien format accepté', async () => {
    const h = await hashPin('1234')
    expect(h.startsWith('pbkdf2$')).toBe(true)
    expect(await verifyPin('1234', h)).toBe(true)
    expect(await verifyPin('0000', h)).toBe(false)
    expect(h).not.toBe(await hashPin('1234'))
    expect(await verifyPin('1234', await sha256('pecule:1234'))).toBe(true)
  })
})

import { annualProvisions, canAfford, financialWeather, projection, todayAllowance } from '../src/lib/copilot'
import { monthEnd } from '../src/lib/utils'
describe('lot 3 : copilote', () => {
  const ref = new Date().toISOString().slice(0, 10)
  it('le disponible du jour baisse exactement de ce qu\'on dépense aujourd\'hui', () => {
    const d = buildInitialData() as any
    const before = todayAllowance(d, ref)
    const acc = d.accounts.find((a: any) => !a.deleted && a.type === 'courant')
    const cat = d.categories.find((c: any) => c.kind === 'expense' && !c.essential)
    d.transactions.push({ id: 'x1', createdAt: ref + 'T12:00:00Z', updatedAt: ref + 'T12:00:00Z', kind: 'expense', amount: 12, date: ref, accountId: acc.id, categoryId: cat.id, paymentMethod: 'carte' })
    const after = todayAllowance(d, ref)
    expect(after.perDay).toBeCloseTo(before.perDay, 1)
    expect(after.allowance).toBeCloseTo(before.allowance - 12, 1)
  })
  it('projection : part du solde actuel et couvre 60 jours', () => {
    const d = buildInitialData() as any
    const p = projection(d, ref, 60)
    expect(p.series.length).toBe(61)
    expect(p.series[0].date).toBe(ref)
    // cohérente avec la « fin du mois » de l'accueil
    const endPt = p.series.find((x) => x.date === monthEnd(ref))!
    expect(endPt.value).toBeCloseTo(monthOverview(d, ref).forecastEnd, 0)
  })
  it('je peux me le permettre : petit achat oui, achat énorme attends', () => {
    const d = buildInitialData() as any
    expect(canAfford(d, 1, ref).verdict).not.toBe('attends')
    const huge = canAfford(d, 1_000_000, ref)
    expect(huge.verdict).toBe('attends')
    expect(huge.from).toBeUndefined()
  })
  it('météo : 30 jours', () => {
    expect(financialWeather(buildInitialData() as any, ref).days.length).toBe(30)
  })
  it('dépense annuelle répartie jusqu\'à son échéance', () => {
    const d = buildInitialData() as any
    const acc = d.accounts.find((a: any) => !a.deleted)
    const r0 = '2026-03-10'
    d.recurrings.push({ id: 'ct', createdAt: r0, updatedAt: r0, name: 'Contrôle technique', kind: 'expense', amount: 90, frequency: 'yearly', startDate: '2026-09-10', accountId: acc.id, active: true })
    const a = annualProvisions(d, r0)
    const ct = a.items.find((i) => i.recurring.id === 'ct')!
    expect(ct.months).toBe(6)
    expect(ct.monthly).toBe(15)
  })
})

import { quinzaineInterest, nextQuinzaine, quinzaineStart, simulateScenarios, gainsCounter, wealthProjection } from '../src/lib/wealth'
describe('lot 4 : épargne et décisions', () => {
  const mk = (over: any = {}) => {
    const d = buildStart({ firstName: '', balance: 0 } as any) as any
    const t0 = '2025-01-01T00:00:00Z'
    d.accounts.push({ id: 'la', createdAt: t0, updatedAt: t0, name: 'Livret A', type: 'livret_a', initialBalance: 0, balanceDate: '2024-12-31', includeInNetWorth: true, rate: 3, ...over })
    return d
  }
  it('dates de quinzaine', () => {
    expect(nextQuinzaine('2026-01-10')).toBe('2026-01-16')
    expect(nextQuinzaine('2026-01-16')).toBe('2026-02-01')
    expect(quinzaineStart('2026-03-20')).toBe('2026-03-16')
  })
  it('un versement rapporte à partir de la quinzaine suivante, un retrait cesse dès le début de la sienne', () => {
    const d = mk()
    const cc = d.accounts.find((a: any) => a.type === 'courant')
    d.transactions.push({ id: 'v', createdAt: '2025-01-10T10:00:00Z', updatedAt: '2025-01-10T10:00:00Z', kind: 'transfer', amount: 1000, date: '2025-01-10', accountId: cc.id, toAccountId: 'la' })
    const a = d.accounts.find((x: any) => x.id === 'la')
    expect(quinzaineInterest(d, a, 2025, '2025-12-31').total).toBeCloseTo(1000 * 0.03 * 23 / 24, 2)
    d.transactions.push({ id: 'r', createdAt: '2025-03-20T10:00:00Z', updatedAt: '2025-03-20T10:00:00Z', kind: 'transfer', amount: 500, date: '2025-03-20', accountId: 'la', toAccountId: cc.id })
    // 1000 € sur 4 quinzaines (16 janv. → 15 mars), puis 500 € sur 19 quinzaines
    expect(quinzaineInterest(d, a, 2025, '2025-12-31').total).toBeCloseTo((1000 * 4 + 500 * 19) * 0.03 / 24, 2)
  })
  it('changement de taux en cours d\'année', () => {
    const d = mk({ initialBalance: 2400, rateHistory: [{ from: '2000-01-01', rate: 3 }, { from: '2025-08-01', rate: 2.4 }] })
    const a = d.accounts.find((x: any) => x.id === 'la')
    expect(quinzaineInterest(d, a, 2025, '2025-12-31').total).toBeCloseTo(2400 * (0.03 * 14 + 0.024 * 10) / 24, 2)
  })
  it('stress test : une réparation de 800 € baisse le point bas de 800 €', () => {
    const d = buildInitialData() as any
    const none = simulateScenarios(d, [], 6)
    const rep = simulateScenarios(d, [{ name: 'r', items: [{ kind: 'once', label: 'Réparation', amount: -800, start: 0 }] }], 6)
    expect(rep.totalCost).toBe(-800)
    expect(rep.series[5].scenario).toBeCloseTo(none.series[5].scenario - 800, 2)
  })
  it('compteur de gains : abonnement résilié et envie abandonnée', () => {
    const d = buildInitialData() as any
    const acc = d.accounts.find((a: any) => !a.deleted)
    d.recurrings.push({ id: 'nf', createdAt: '2026-01-01', updatedAt: '2026-01-01', name: 'Streaming', kind: 'expense', amount: 10, frequency: 'monthly', startDate: '2025-01-01', accountId: acc.id, active: false, endDate: '2026-01-01', isSubscription: true })
    d.wishes = [{ id: 'w', createdAt: '', updatedAt: '', name: 'Casque', price: 120, status: 'dropped', decideAfter: '' }]
    const g = gainsCounter(d, '2026-07-01')
    expect(g.lines[0].value).toBeCloseTo(10 * 181 / 30.44, 1)
    expect(g.lines[1].value).toBe(120)
    expect(wealthProjection(d).points.length).toBe(5)
  })
})

import { migrate as migrate5 } from '../src/lib/merge'
import { financialSummaryForAI, generateInsights as gen5 } from '../src/lib/coach'
describe('lot 5 et compatibilité', () => {
  it('d\'anciennes données (sans envies, scénarios ni propriétaire) se chargent sans perte', () => {
    const old: any = buildInitialData()
    delete old.wishes; delete old.scenarios; delete old.ownerId
    const n = old.transactions.length
    const m = migrate5(old)
    expect(m.wishes).toEqual([])
    expect(m.scenarios).toEqual([])
    expect(m.transactions.length).toBe(n)
  })
  it('IA : sans accord, les noms et le profil ne partent pas', () => {
    const d: any = buildInitialData()
    const s = JSON.stringify(financialSummaryForAI(d))
    for (const r of d.recurrings) expect(s.includes(`"${r.name}"`)).toBe(false)
    expect(s.includes('non partagée')).toBe(true)
    const withNames = JSON.stringify(financialSummaryForAI({ ...d, settings: { ...d.settings, aiShare: { names: true, profile: true } } }))
    expect(withNames.includes(d.recurrings[0].name)).toBe(true)
  })
  it('règle : épargner 10 % d\'un revenu reçu', () => {
    const d: any = buildInitialData()
    const ref = new Date().toISOString().slice(0, 10)
    const acc = d.accounts.find((a: any) => a.type === 'courant')
    d.transactions.push({ id: 'sal', createdAt: ref + 'T08:00:00Z', updatedAt: ref + 'T08:00:00Z', kind: 'income', amount: 1000, date: ref, accountId: acc.id, categoryId: d.categories.find((c: any) => c.kind === 'income').id })
    d.settings.rules = { saveOnIncomePct: 10 }
    const ins = gen5(d, ref).find((i) => i.id.startsWith('rule-save'))
    expect(ins).toBeTruthy()
  })
})
