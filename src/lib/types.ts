// Modèle de données de Pécule.
// Chaque entité possède un identifiant, une date de mise à jour (synchronisation
// multi-appareils par fusion "dernière modification gagnante") et un indicateur
// de suppression logique (tombstone) pour propager les suppressions.

export type ID = string
/** Date locale au format AAAA-MM-JJ */
export type DateStr = string

export interface Entity {
  id: ID
  createdAt: string
  updatedAt: string
  deleted?: boolean
}

export type AccountType =
  | 'courant'
  | 'livret_a'
  | 'lep'
  | 'livret'
  | 'neo'
  | 'especes'
  | 'placement'
  | 'credit'

export interface Account extends Entity {
  /** Dernier pointage de ce compte avec la banque */
  reconciledAt?: string
  name: string
  type: AccountType
  /** Solde à la date balanceDate (les opérations antérieures ou égales y sont déjà incluses) */
  initialBalance: number
  balanceDate: DateStr
  /** Instant de saisie du solde : les opérations du même jour saisies avant y sont incluses */
  balanceSetAt?: string
  color: string
  includeInNetWorth: boolean
  archived?: boolean
  /** Taux annuel (livrets, placements) ou taux du crédit, en % */
  rate?: number
  /** Historique des taux : chaque taux s'applique à partir de sa date */
  rateHistory?: Array<{ from: DateStr; rate: number }>
  /** Échéance (PEL, compte à terme…) : un rappel est envoyé avant */
  maturityDate?: DateStr
  /** Plafond de dépôt (livrets réglementés) */
  ceiling?: number
  /** Produit d'épargne du catalogue (liste à cocher) */
  productId?: string
}

export type TxKind = 'expense' | 'income' | 'transfer'

export interface Transaction extends Entity {
  kind: TxKind
  /** Toujours positif, en euros */
  amount: number
  /** Dépense ou revenu en devise étrangère : montant et devise d'origine (amount reste en euros) */
  currency?: string
  originalAmount?: number
  /** Taux appliqué (1 devise = x €) et date de ce taux */
  fxRate?: number
  fxDate?: DateStr
  date: DateStr
  categoryId?: ID
  subcategory?: string
  accountId: ID
  /** Pour un transfert : compte de destination */
  toAccountId?: ID
  /** Remboursement de dette : le compte crédit dont le capital diminue */
  debtAccountId?: ID
  paymentMethod?: PaymentMethod
  description: string
  receiptId?: string
  /** true si la dépense est récurrente (et non exceptionnelle) */
  recurring?: boolean
  recurringId?: ID
  /** Date d'échéance de la récurrence associée */
  occurrence?: DateStr
  goalId?: ID
  importHash?: string
  note?: string
  /** Achat marqué comme impulsif */
  impulse?: boolean
  /** Ressenti quelques jours après l'achat */
  satisfaction?: 'top' | 'bof' | 'regret'
  /** Dépense partagée : nombre de personnes (toi compris) et ta part */
  shared?: { participants: number; myShare: number }
  /** Remboursement rattaché à une dépense : diminue la dépense au lieu de compter comme un revenu */
  reimbursesTxId?: ID
}

export type PaymentMethod = 'carte' | 'prelevement' | 'virement' | 'especes' | 'cheque' | 'paypal' | 'autre'

export type IncomeType =
  | 'salaire'
  | 'chomage'
  | 'aides'
  | 'pro'
  | 'exceptionnel'
  | 'remboursement'
  | 'cadeau'
  | 'autre'

export type Frequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly'

export interface Recurring extends Entity {
  kind: 'income' | 'expense'
  name: string
  amount: number
  categoryId?: ID
  subcategory?: string
  accountId: ID
  debtAccountId?: ID
  frequency: Frequency
  /** Première échéance (sert d'ancre au calcul des suivantes) */
  startDate: DateStr
  endDate?: DateStr
  paymentMethod?: PaymentMethod
  isSubscription?: boolean
  /** Enregistrer automatiquement l'opération le jour J */
  autoPost: boolean
  remindDaysBefore?: number
  incomeType?: IncomeType
  active: boolean
  /** Échéances ignorées (AAAA-MM-JJ) */
  skipped?: DateStr[]
  /** Dernière fois que l'utilisateur a confirmé que l'abonnement était utile */
  lastReviewedAt?: DateStr
  usage?: 'souvent' | 'parfois' | 'rarement'
  icon?: string
  color?: string
}

export interface Category extends Entity {
  name: string
  kind: 'expense' | 'income'
  icon: string
  color: string
  subcategories: string[]
  /** Dépense essentielle (non évitable) — utilisée par le coach */
  essential?: boolean
  system?: boolean
}

export interface Budget extends Entity {
  categoryId: ID
  /** Budget limité à une sous-catégorie (ex. Sport › Padel) */
  subcategory?: string
  amount: number
  rollover: boolean
  /** Premier mois d'application AAAA-MM */
  startMonth: string
}

export interface Goal extends Entity {
  name: string
  icon: string
  color: string
  target: number
  /** Montant déjà épargné avant la création de l'objectif dans l'application */
  initialAmount: number
  targetDate?: DateStr
  accountId?: ID
  monthlyPlan: number
  priority: number
  achievedAt?: string
  archived?: boolean
  kind?: 'securite' | 'voiture' | 'vacances' | 'entreprise' | 'logement' | 'projet' | 'autre'
  /** Coffre virtuel : l'argent est réservé dans un compte, sans virement (le montant mis de côté est initialAmount) */
  vault?: boolean
}

export type ChallengeType = 'no_spend_days' | 'category_pause' | 'save_amount' | 'log_streak' | 'spend_cap'

export interface Challenge extends Entity {
  type: ChallengeType
  title: string
  description: string
  startDate: DateStr
  endDate: DateStr
  target: number
  categoryId?: ID
  completedAt?: string
  failedAt?: string
  abandoned?: boolean
}

export type NotificationType =
  | 'bill_upcoming'
  | 'budget_over'
  | 'budget_risk'
  | 'low_balance'
  | 'income_expected'
  | 'unusual_expense'
  | 'subscription_renewal'
  | 'log_reminder'
  | 'save_reminder'
  | 'goal_reached'
  | 'weekly_report'
  | 'monthly_report'
  | 'advice'
  | 'iou_reminder'
  | 'key_date'
  | 'reconcile'
  | 'wish_ready'

export interface AppNotification extends Entity {
  /** Clé de déduplication : la même alerte n'est jamais envoyée deux fois */
  key: string
  type: NotificationType
  title: string
  body: string
  date: string
  read: boolean
  url?: string
  pushed?: boolean
}

export interface NotificationPrefs {
  enabled: Record<NotificationType, boolean>
  quietStart: number // heure 0-23
  quietEnd: number
  reminderHour: number
  billDaysBefore: number
  budgetWarnPct: number
  lowBalanceThreshold: number
  /** Notifications discrètes : aucun montant ni nom sur l'écran verrouillé */
  discreet?: boolean
  unusualFactor: number
  weeklyReportDay: number // 0 = dimanche
  logReminderFrequency: 'daily' | 'every2days' | 'weekly' | 'off'
}

export type AppStyle = 'aurore' | 'minimal' | 'brutal' | 'emeraude' | 'pastel'

export type Accent = 'indigo' | 'emeraude' | 'corail' | 'ambre' | 'ocean' | 'rose'

export interface Settings {
  /** Accueil épuré */
  essential?: boolean
  updatedAt: string
  /** Ton de l'assistant */
  coachTone?: 'bienveillant' | 'pragmatique' | 'exigeant'
  /** Dernier pointage des comptes avec la banque */
  lastReconciledAt?: string
  /** Règles personnelles : de simples suggestions, jamais de virement automatique */
  rules?: { saveOnIncomePct?: number; sundaySplit?: boolean }
  /** Ce qui peut être envoyé à l'IA facultative */
  aiShare?: { names: boolean; profile: boolean }
  /** Date de modification de chaque réglage, pour fusionner réglage par réglage */
  fieldUpdatedAt?: Record<string, string>
  firstName: string
  age?: number
  livingSituation: 'parents' | 'locataire' | 'proprietaire' | 'autre'
  /** Estimation des autres dépenses courantes non encore renseignées */
  otherExpensesEstimate: number
  monthlySavingsTarget: number
  /** Nombre de mois de dépenses visés pour l'épargne de précaution */
  emergencyMonths: number
  theme: 'dark' | 'light' | 'system'
  accent: Accent
  /** Style visuel global de l'application */
  style: AppStyle
  hideAmounts: boolean
  gamification: boolean
  haptics: boolean
  onboarded: boolean
  notif: NotificationPrefs
  pinHash?: string
  aiEnabled: boolean
  quickAdds: QuickAdd[]
  projects: string
  /** Mode « mois serré » : automatique quand le solde prévu passe dans le rouge */
  tightMode: 'auto' | 'on' | 'off'
  /** Coût en temps des achats impulsifs */
  timeCost: boolean
  /** Bulle de l'assistant : côté, hauteur (0 = haut de la zone, 1 = bas) et visibilité */
  orb: { side: 'left' | 'right'; y: number; hidden: boolean; mode?: 'auto' | 'always'; tab?: boolean }
  /** Carte « Bien démarrer » masquée */
  setupDismissed?: boolean
  /** Paliers d'épargne déjà fêtés */
  milestonesSeen?: number[]
  /** Dates clés personnelles */
  keyDates: KeyDate[]
}

/** Argent prêté ou emprunté à une personne */
export interface Iou extends Entity {
  person: string
  amount: number
  direction: 'owed_to_me' | 'i_owe'
  date: DateStr
  dueDate?: DateStr
  note?: string
  settledAt?: string
  /** Dépense partagée d'origine */
  txId?: ID
  /** Opération créée quand le remboursement a été encaissé (pour pouvoir l'annuler) */
  settledTxId?: ID
  /** Nature de la somme attendue : une personne, un colis renvoyé, la santé, une caution… */
  kind?: IouKind
}

/** Un changement envisagé (achat, nouveau loyer, perte de revenu…) dans le centre de décision */
export interface ScenarioItem {
  kind: 'once' | 'monthly'
  label: string
  /** Positif = rentrée d'argent, négatif = dépense */
  amount: number
  /** Mois de départ, compté depuis le mois en cours (0 = ce mois-ci) */
  start: number
  /** Durée en mois pour un changement mensuel (vide = sans fin) */
  months?: number
}

export interface Scenario extends Entity {
  name: string
  items: ScenarioItem[]
  /** Journal : décision prise, avec sa raison et l'effet attendu */
  decision?: { decidedAt: string; reason: string; expectedMonthly: number; baselineMonthly: number }
}

export type IouKind = 'personne' | 'colis' | 'sante' | 'caution' | 'garantie' | 'commercant' | 'autre'

/** Liste d'envies : un achat qu'on se laisse le temps de réfléchir */
export interface Wish extends Entity {
  name: string
  price: number
  url?: string
  note?: string
  /** Date à partir de laquelle l'assistant demande si on le veut toujours */
  decideAfter: string
  status: 'waiting' | 'bought' | 'dropped'
  decidedAt?: string
}

export interface KeyDate {
  id: ID
  label: string
  date: DateStr
}

export interface QuickAdd {
  id: ID
  label: string
  amount: number
  categoryId: ID
  subcategory?: string
}

export interface AppData {
  version: number
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
  recurrings: Recurring[]
  budgets: Budget[]
  goals: Goal[]
  challenges: Challenge[]
  notifications: AppNotification[]
  ious: Iou[]
  wishes: Wish[]
  scenarios: Scenario[]
  settings: Settings
  /** Compte auquel appartiennent ces données (empêche de les mélanger avec un autre compte) */
  ownerId?: string
}

export type CollectionKey = Exclude<keyof AppData, 'version' | 'settings' | 'ownerId'>
