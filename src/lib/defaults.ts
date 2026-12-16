import type { Account, AppData, Budget, Category, Goal, IncomeType, NotificationPrefs, Recurring, Settings } from './types'
import { addMonths, nowIso, today, toDateStr, parseDate, uid } from './utils'

export const DATA_VERSION = 1

const base = () => {
  const t = nowIso()
  return { id: uid(), createdAt: t, updatedAt: t }
}

export const EXPENSE_CATEGORIES: Array<Pick<Category, 'name' | 'icon' | 'color' | 'subcategories' | 'essential'>> = [
  { name: 'Restaurants', icon: 'Utensils', color: '#f97362', subcategories: ['Restaurant', 'Fast-food', 'Café', 'Livraison', 'Bar'] },
  { name: 'Courses', icon: 'ShoppingCart', color: '#34d399', subcategories: ['Supermarché', 'Marché', 'Boulangerie'], essential: true },
  { name: 'Transport', icon: 'Bus', color: '#60a5fa', subcategories: ['Transports en commun', 'Train', 'VTC / Taxi', 'Vélo / trottinette'], essential: true },
  { name: 'Voiture', icon: 'Car', color: '#38bdf8', subcategories: ['Carburant', 'Assurance', 'Entretien', 'Péage', 'Stationnement'], essential: true },
  { name: 'Abonnements', icon: 'Repeat', color: '#a78bfa', subcategories: ['Streaming', 'Cloud', 'Musique', 'Logiciels', 'Presse'] },
  { name: 'Téléphone', icon: 'Smartphone', color: '#818cf8', subcategories: ['Forfait mobile', 'Box internet', 'Matériel'], essential: true },
  { name: 'Sport', icon: 'Dumbbell', color: '#2dd4bf', subcategories: ['Padel', 'Salle de sport', 'Équipement', 'Compétition'] },
  { name: 'Loisirs', icon: 'Gamepad2', color: '#f472b6', subcategories: ['Sorties', 'Jeux vidéo', 'Cinéma', 'Concerts', 'Livres'] },
  { name: 'Shopping', icon: 'ShoppingBag', color: '#fb923c', subcategories: ['Vêtements', 'High-tech', 'Maison', 'Beauté'] },
  { name: 'Santé', icon: 'HeartPulse', color: '#f87171', subcategories: ['Pharmacie', 'Médecin', 'Mutuelle', 'Optique'], essential: true },
  { name: 'Voyages', icon: 'Plane', color: '#22d3ee', subcategories: ['Transport', 'Hébergement', 'Activités', 'Visa / formalités'] },
  { name: 'Crédits', icon: 'Landmark', color: '#94a3b8', subcategories: ['Crédit consommation', 'Crédit auto', 'Prêt étudiant'], essential: true },
  { name: 'Dépenses professionnelles', icon: 'Briefcase', color: '#fbbf24', subcategories: ['Matériel', 'Fournitures', 'Formation', 'Démarches', 'Marketing'] },
  { name: 'Autres', icon: 'CircleEllipsis', color: '#9ca3af', subcategories: ['Cadeaux', 'Frais bancaires', 'Divers'] },
]

export const INCOME_CATEGORIES: Array<Pick<Category, 'name' | 'icon' | 'color' | 'subcategories'> & { type: string }> = [
  { type: 'salaire', name: 'Salaire', icon: 'Briefcase', color: '#34d399', subcategories: ['Salaire net', 'Prime', 'Heures sup.'] },
  { type: 'chomage', name: 'Allocations chômage', icon: 'Landmark', color: '#60a5fa', subcategories: ['ARE'] },
  { type: 'aides', name: 'Aides', icon: 'HandCoins', color: '#a78bfa', subcategories: ['CAF', "Prime d'activité", 'Autre aide'] },
  { type: 'pro', name: 'Revenus professionnels', icon: 'Briefcase', color: '#fbbf24', subcategories: ['Ventes', 'Prestations', 'Freelance'] },
  { type: 'exceptionnel', name: 'Revenus exceptionnels', icon: 'Sparkles', color: '#f472b6', subcategories: ['Revente', 'Gain', 'Autre'] },
  { type: 'remboursement', name: 'Remboursements', icon: 'Undo2', color: '#2dd4bf', subcategories: ['Santé', 'Ami / famille', 'Commerçant'] },
  { type: 'cadeau', name: 'Cadeaux', icon: 'Gift', color: '#fb7185', subcategories: ['Anniversaire', 'Fêtes', 'Famille'] },
  { type: 'autre', name: 'Autres revenus', icon: 'Coins', color: '#9ca3af', subcategories: [] },
]

export const defaultNotifPrefs = (): NotificationPrefs => ({
  enabled: {
    bill_upcoming: true,
    budget_over: true,
    budget_risk: true,
    low_balance: true,
    income_expected: true,
    unusual_expense: true,
    subscription_renewal: true,
    log_reminder: true,
    save_reminder: true,
    goal_reached: true,
    weekly_report: true,
    monthly_report: true,
    advice: true,
    iou_reminder: true,
    key_date: true,
    reconcile: true,
    wish_ready: true,
  },
  quietStart: 22,
  quietEnd: 8,
  reminderHour: 20,
  billDaysBefore: 2,
  budgetWarnPct: 0.8,
  lowBalanceThreshold: 100,
  unusualFactor: 2.5,
  weeklyReportDay: 0,
  logReminderFrequency: 'daily',
})

export const defaultSettings = (): Settings => ({
  updatedAt: nowIso(),
  firstName: '',
  age: undefined,
  livingSituation: 'autre',
  otherExpensesEstimate: 0,
  monthlySavingsTarget: 0,
  emergencyMonths: 6,
  theme: 'dark',
  accent: 'indigo',
  style: 'aurore',
  hideAmounts: false,
  gamification: true,
  haptics: true,
  onboarded: false,
  notif: defaultNotifPrefs(),
  aiEnabled: false,
  quickAdds: [],
  tightMode: 'auto',
  timeCost: true,
  orb: { side: 'right', y: 0.85, hidden: false, mode: 'auto', tab: true },
  keyDates: [],
  projects: '',
})

export interface SeedOptions {
  firstName?: string
  checking?: number
  livretA?: number
  revolut?: number
  cash?: number
  creditRemaining?: number
  creditRate?: number
  incomeDay?: number
  chomageEnd?: string
}

/** Jeu de données d'exemple (utilisé par les tests). */
export function buildExampleData(opts: SeedOptions = {}): AppData {
  const t = today()
  const ym = t.slice(0, 7)
  const dayOf = (d: number) => {
    const dt = parseDate(ym + '-01')
    dt.setDate(Math.min(d, 28))
    return toDateStr(dt)
  }

  const categories: Category[] = [
    ...EXPENSE_CATEGORIES.map((c) => ({ ...base(), kind: 'expense' as const, system: true, ...c })),
    ...INCOME_CATEGORIES.map(({ type, ...c }) => ({ ...base(), id: 'inc-' + type, kind: 'income' as const, system: true, ...c })),
  ]
  const cat = (name: string) => categories.find((c) => c.name === name)!.id

  const courant: Account = { ...base(), name: 'Compte courant', type: 'courant', initialBalance: opts.checking ?? 0, balanceDate: t, balanceSetAt: nowIso(), color: '#6366f1', includeInNetWorth: true }
  const livretA: Account = { ...base(), name: 'Livret A', type: 'livret_a', initialBalance: opts.livretA ?? 0, balanceDate: t, balanceSetAt: nowIso(), color: '#34d399', includeInNetWorth: true }
  const revolut: Account = { ...base(), name: 'Revolut', type: 'neo', initialBalance: opts.revolut ?? 0, balanceDate: t, balanceSetAt: nowIso(), color: '#38bdf8', includeInNetWorth: true }
  const cash: Account = { ...base(), name: 'Espèces', type: 'especes', initialBalance: opts.cash ?? 0, balanceDate: t, balanceSetAt: nowIso(), color: '#fbbf24', includeInNetWorth: true }
  const accounts: Account[] = [courant, livretA, revolut, cash]

  let creditAccount: Account | undefined
  if (opts.creditRemaining && opts.creditRemaining > 0) {
    creditAccount = { ...base(), name: 'Crédit', type: 'credit', initialBalance: -Math.abs(opts.creditRemaining), balanceDate: t, balanceSetAt: nowIso(), color: '#94a3b8', includeInNetWorth: true, rate: opts.creditRate }
    accounts.push(creditAccount)
  }

  const rec = (r: Omit<Recurring, 'id' | 'createdAt' | 'updatedAt'>): Recurring => ({ ...base(), ...r })
  const recurrings: Recurring[] = [
    rec({ kind: 'income', name: 'Allocation chômage (ARE)', amount: 844.8, categoryId: 'inc-chomage', subcategory: 'ARE', accountId: courant.id, frequency: 'monthly', startDate: dayOf(opts.incomeDay ?? 3), endDate: opts.chomageEnd || undefined, paymentMethod: 'virement', autoPost: false, incomeType: 'chomage', active: true }),
    rec({ kind: 'expense', name: 'Free Mobile', amount: 19.99, categoryId: cat('Téléphone'), subcategory: 'Forfait mobile', accountId: courant.id, frequency: 'monthly', startDate: dayOf(5), paymentMethod: 'prelevement', isSubscription: true, autoPost: true, remindDaysBefore: 2, active: true, icon: 'Smartphone', color: '#ef4444', usage: 'souvent' }),
    rec({ kind: 'expense', name: 'Crédit', amount: 54, categoryId: cat('Crédits'), subcategory: 'Crédit consommation', accountId: courant.id, debtAccountId: creditAccount?.id, frequency: 'monthly', startDate: dayOf(10), paymentMethod: 'prelevement', autoPost: true, remindDaysBefore: 2, active: true, icon: 'Landmark', color: '#94a3b8' }),
    rec({ kind: 'expense', name: 'iCloud+', amount: 0.99, categoryId: cat('Abonnements'), subcategory: 'Cloud', accountId: courant.id, frequency: 'monthly', startDate: dayOf(20), paymentMethod: 'carte', isSubscription: true, autoPost: true, remindDaysBefore: 1, active: true, icon: 'Cloud', color: '#60a5fa', usage: 'souvent' }),
  ]

  const bud = (categoryId: string, amount: number, subcategory?: string): Budget => ({ ...base(), categoryId, subcategory, amount, rollover: false, startMonth: ym })
  const budgets: Budget[] = [bud(cat('Restaurants'), 70), bud(cat('Sport'), 60, 'Padel')]

  const goals: Goal[] = [
    { ...base(), name: 'Épargne de sécurité', icon: 'ShieldCheck', color: '#34d399', target: 2000, initialAmount: opts.livretA ?? 0, targetDate: addMonths(t, 10), accountId: livretA.id, monthlyPlan: 200, priority: 1, kind: 'securite' },
    { ...base(), name: 'Lancer ma pâtisserie', icon: 'CakeSlice', color: '#fbbf24', target: 3000, initialAmount: 0, targetDate: addMonths(t, 30), accountId: livretA.id, monthlyPlan: 100, priority: 2, kind: 'entreprise' },
  ]

  const settings = defaultSettings()
  settings.firstName = opts.firstName ?? ''
  settings.otherExpensesEstimate = 100
  settings.monthlySavingsTarget = 300
  settings.livingSituation = 'parents'
  settings.quickAdds = [
    { id: uid(), label: 'Padel', amount: 15, categoryId: cat('Sport'), subcategory: 'Padel' },
    { id: uid(), label: 'Resto', amount: 15, categoryId: cat('Restaurants'), subcategory: 'Restaurant' },
    { id: uid(), label: 'Café', amount: 2.5, categoryId: cat('Restaurants'), subcategory: 'Café' },
    { id: uid(), label: 'Courses', amount: 20, categoryId: cat('Courses'), subcategory: 'Supermarché' },
  ]

  return {
    version: DATA_VERSION,
    accounts,
    categories,
    transactions: [],
    recurrings,
    budgets,
    goals,
    challenges: [],
    notifications: [],
    ious: [],
    wishes: [],
    scenarios: [],
    settings,
  }
}

export interface StartOptions {
  firstName?: string
  checking?: number
  livretA?: number
  cash?: number
  incomeType?: IncomeType
  incomeAmount?: number
  incomeDay?: number
  incomeEnd?: string
}

const INCOME_LABELS: Record<string, string> = { salaire: 'Salaire', chomage: 'Allocation chômage', aides: 'Aides', pro: 'Revenus professionnels', autre: 'Revenu mensuel' }

/** Point de départ d'un nouvel utilisateur : tout est à zéro, rien n'est prérempli. */
export function buildInitialData(opts: StartOptions = {}): AppData {
  const t = today()
  const categories: Category[] = [
    ...EXPENSE_CATEGORIES.map((c) => ({ ...base(), kind: 'expense' as const, system: true, ...c })),
    ...INCOME_CATEGORIES.map(({ type, ...c }) => ({ ...base(), id: 'inc-' + type, kind: 'income' as const, system: true, ...c })),
  ]
  const acc = (name: string, type: Account['type'], balance: number, color: string): Account => ({ ...base(), name, type, initialBalance: balance, balanceDate: t, balanceSetAt: nowIso(), color, includeInNetWorth: true })
  const courant = acc('Compte courant', 'courant', opts.checking ?? 0, '#6366f1')
  const accounts: Account[] = [courant]
  if (opts.livretA) accounts.push(acc('Livret A', 'livret_a', opts.livretA, '#34d399'))
  if (opts.cash) accounts.push(acc('Espèces', 'especes', opts.cash, '#fbbf24'))
  const recurrings: Recurring[] = []
  if (opts.incomeAmount && opts.incomeAmount > 0) {
    const type = opts.incomeType ?? 'salaire'
    const d = parseDate(t.slice(0, 7) + '-01')
    d.setDate(Math.min(Math.max(1, opts.incomeDay ?? 1), 28))
    recurrings.push({ ...base(), kind: 'income', name: INCOME_LABELS[type] ?? 'Revenu', amount: opts.incomeAmount, categoryId: 'inc-' + type, accountId: courant.id, frequency: 'monthly', startDate: toDateStr(d), endDate: opts.incomeEnd || undefined, paymentMethod: 'virement', autoPost: false, incomeType: type, active: true })
  }
  const settings = defaultSettings()
  settings.firstName = opts.firstName ?? ''
  return { version: DATA_VERSION, accounts, categories, transactions: [], recurrings, budgets: [], goals: [], challenges: [], notifications: [], ious: [], wishes: [], scenarios: [], settings }
}

export const emptyData = (): AppData => ({
  version: DATA_VERSION,
  accounts: [], categories: [], transactions: [], recurrings: [], budgets: [], goals: [], challenges: [], notifications: [], ious: [], wishes: [], scenarios: [],
  settings: defaultSettings(),
})

export const ACCOUNT_TYPES: Record<string, { label: string; icon: string; liquid: boolean; savings: boolean }> = {
  courant: { label: 'Compte courant', icon: 'Wallet', liquid: true, savings: false },
  livret_a: { label: 'Livret A', icon: 'PiggyBank', liquid: false, savings: true },
  lep: { label: 'LEP (Livret d’épargne populaire)', icon: 'PiggyBank', liquid: false, savings: true },
  livret: { label: 'Autre livret (LDDS…)', icon: 'PiggyBank', liquid: false, savings: true },
  neo: { label: 'Néobanque (Revolut…)', icon: 'CreditCard', liquid: true, savings: false },
  especes: { label: 'Espèces', icon: 'Banknote', liquid: true, savings: false },
  placement: { label: 'Placement', icon: 'TrendingUp', liquid: false, savings: true },
  credit: { label: 'Crédit / dette', icon: 'Landmark', liquid: false, savings: false },
}

export const PAYMENT_METHODS: Record<string, string> = {
  carte: 'Carte bancaire',
  prelevement: 'Prélèvement',
  virement: 'Virement',
  especes: 'Espèces',
  cheque: 'Chèque',
  paypal: 'PayPal / Lydia',
  autre: 'Autre',
}

export const FREQUENCIES: Record<string, string> = {
  weekly: 'Hebdomadaire',
  monthly: 'Mensuelle',
  quarterly: 'Trimestrielle',
  yearly: 'Annuelle',
}

export const GOAL_PRESETS = [
  { kind: 'securite', name: 'Épargne de sécurité', icon: 'ShieldCheck', color: '#34d399' },
  { kind: 'voiture', name: 'Acheter une voiture', icon: 'Car', color: '#38bdf8' },
  { kind: 'vacances', name: 'Partir en vacances', icon: 'Plane', color: '#f472b6' },
  { kind: 'entreprise', name: 'Créer mon entreprise', icon: 'CakeSlice', color: '#fbbf24' },
  { kind: 'logement', name: 'Acheter un logement', icon: 'House', color: '#a78bfa' },
  { kind: 'projet', name: 'Projet personnel', icon: 'Sparkles', color: '#f97362' },
] as const
