// Import de relevés bancaires CSV (formats des banques françaises, Revolut, etc.)
// avec détection automatique des colonnes, du format de date et des doublons.

import Papa from 'papaparse'
import type { AppData, Category, Transaction } from './types'
import { alive } from './finance'
import { hashString, normalize, parseAmount, round2 } from './utils'

export interface CsvMapping {
  date: number
  label: number
  amount: number // -1 si colonnes débit/crédit séparées
  debit: number
  credit: number
  dateFormat: 'dmy' | 'ymd' | 'mdy'
}

export interface ParsedCsv {
  headers: string[]
  rows: string[][]
  mapping: CsvMapping
}

const find = (headers: string[], keys: string[]) => headers.findIndex((h) => keys.some((k) => normalize(h).includes(k)))

export function parseCsv(text: string): ParsedCsv {
  // retire l'éventuel préambule (lignes d'en-tête de banque avant le tableau)
  const res = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: true, delimiter: '' })
  let rows = (res.data as string[][]).filter((r) => r.some((c) => c?.trim()))
  const headerIdx = rows.findIndex((r) => r.some((c) => /date/i.test(c)) && r.length >= 3)
  const headers = (headerIdx >= 0 ? rows[headerIdx] : rows[0]).map((h) => h.trim())
  rows = rows.slice((headerIdx >= 0 ? headerIdx : 0) + 1).filter((r) => r.length >= Math.min(3, headers.length))

  const date = Math.max(0, find(headers, ['date operation', "date d'operation", 'date de comptabilisation', 'completed date', 'started date', 'date']))
  const label = find(headers, ['libelle', 'description', 'intitule', 'label', 'operation', 'detail', 'beneficiaire'])
  const amount = find(headers, ['montant', 'amount', 'somme', 'valeur'])
  const debit = find(headers, ['debit', 'sortie'])
  const credit = find(headers, ['credit', 'entree'])
  const sample = rows.slice(0, 20).map((r) => r[date] ?? '')
  const dateFormat: CsvMapping['dateFormat'] = sample.some((s) => /^\d{4}[-/]/.test(s.trim())) ? 'ymd' : 'dmy'
  return {
    headers,
    rows,
    mapping: { date, label: label >= 0 ? label : 1, amount: amount >= 0 ? amount : debit >= 0 ? -1 : 2, debit, credit, dateFormat },
  }
}

export function parseCsvDate(s: string, fmt: CsvMapping['dateFormat']): string | null {
  const t = s.trim().slice(0, 10)
  const parts = t.split(/[-/.]/).map((x) => x.trim())
  if (parts.length < 3) return null
  let y: number, m: number, d: number
  if (fmt === 'ymd') [y, m, d] = parts.map(Number)
  else if (fmt === 'mdy') [m, d, y] = parts.map(Number)
  else [d, m, y] = parts.map(Number)
  if (y < 100) y += 2000
  if (!y || !m || !d || m > 12 || d > 31) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Catégorisation automatique par mots-clés (modifiable après import) */
const RULES: Array<[RegExp, string, string?]> = [
  [/free ?mobile|sfr|orange|bouygues|sosh|red by/i, 'Téléphone', 'Forfait mobile'],
  [/icloud|apple\.com|netflix|spotify|deezer|disney|prime video|canal|youtube|chatgpt|openai|adobe/i, 'Abonnements'],
  [/carrefour|leclerc|auchan|lidl|aldi|intermarche|monoprix|franprix|casino|super u|hyper u|picard|biocoop|grand frais/i, 'Courses', 'Supermarché'],
  [/boulang|patiss/i, 'Courses', 'Boulangerie'],
  [/mcdo|mc donald|burger|kfc|quick|subway|deliveroo|uber ?eats|just ?eat|resto|restaurant|brasserie|pizz|sushi|kebab|starbucks|cafe/i, 'Restaurants'],
  [/sncf|ratp|navigo|tisseo|tcl|keolis|transdev|blablacar|bus|tram|lime|dott|uber(?! ?eats)|bolt|heetch|taxi/i, 'Transport'],
  [/total|esso|shell|bp |avia|carburant|station|peage|sanef|vinci autoroute|aprr|parking|indigo/i, 'Voiture'],
  [/padel|urban soccer|fitness|basic fit|keep cool|decathlon|go sport|sport/i, 'Sport'],
  [/fnac|amazon|zara|h&m|kiabi|primark|ikea|darty|boulanger|cdiscount|vinted|shein|zalando|sephora|action/i, 'Shopping'],
  [/pharmacie|docteur|medecin|doctolib|mutuelle|ameli|cpam|opticien|dentiste/i, 'Santé'],
  [/airbnb|booking|hotel|ryanair|easyjet|air france|transavia|vueling|expedia/i, 'Voyages'],
  [/pret|credit|echeance|cofidis|cetelem|sofinco|floa|oney/i, 'Crédits'],
  [/steam|playstation|psn|xbox|nintendo|cinema|pathe|ugc|fnac spectacles|ticketmaster/i, 'Loisirs'],
  [/metro cash|pro a pro|matfer|mora|cuisine addict|ingredient/i, 'Dépenses professionnelles'],
]
const INCOME_RULES: Array<[RegExp, string]> = [
  [/france travail|pole emploi|allocation|are /i, 'inc-chomage'],
  [/caf|prime d.activite|apl/i, 'inc-aides'],
  [/salaire|paie|payroll|remuneration/i, 'inc-salaire'],
  [/rembours|cpam|ameli/i, 'inc-remboursement'],
]

export function guessCategory(label: string, kind: 'expense' | 'income', categories: Category[]): string | undefined {
  if (kind === 'income') {
    for (const [re, id] of INCOME_RULES) if (re.test(label) && categories.some((c) => c.id === id)) return id
    return categories.find((c) => c.id === 'inc-autre')?.id
  }
  for (const [re, name] of RULES) if (re.test(label)) return categories.find((c) => c.name === name && c.kind === 'expense')?.id
  return categories.find((c) => c.name === 'Autres')?.id
}

export function guessSub(label: string): string | undefined {
  for (const [re, , sub] of RULES) if (sub && re.test(label)) return sub
  return undefined
}

export const txHash = (date: string, amount: number, kind: string, label: string) =>
  hashString(`${date}|${round2(amount).toFixed(2)}|${kind}|${normalize(label).replace(/[^a-z0-9]/g, '').slice(0, 24)}`)

export interface ImportRow {
  include: boolean
  duplicate: boolean
  date: string
  label: string
  amount: number
  kind: 'expense' | 'income'
  categoryId?: string
  subcategory?: string
  hash: string
  error?: string
}

export function buildImportRows(parsed: ParsedCsv, mapping: CsvMapping, data: AppData, accountId: string): ImportRow[] {
  const existing = alive(data.transactions).filter((t) => t.accountId === accountId)
  const hashes = new Set(existing.map((t) => t.importHash).filter(Boolean))
  const loose = new Set(existing.map((t) => `${t.date}|${t.amount.toFixed(2)}|${t.kind}`))
  const seenInFile = new Set<string>()
  const cats = alive(data.categories)
  return parsed.rows.map((r) => {
    const date = parseCsvDate(r[mapping.date] ?? '', mapping.dateFormat)
    const label = (r[mapping.label] ?? '').replace(/\s+/g, ' ').trim()
    let value = NaN
    if (mapping.amount >= 0) value = parseAmount(r[mapping.amount] ?? '')
    else {
      const d = parseAmount(r[mapping.debit] ?? '')
      const c = parseAmount(r[mapping.credit] ?? '')
      value = (Number.isFinite(c) ? Math.abs(c) : 0) - (Number.isFinite(d) ? Math.abs(d) : 0)
      if (!Number.isFinite(d) && !Number.isFinite(c)) value = NaN
    }
    const kind: 'expense' | 'income' = value < 0 ? 'expense' : 'income'
    const amount = round2(Math.abs(value))
    const error = !date ? 'Date illisible' : !Number.isFinite(value) || amount === 0 ? 'Montant illisible' : undefined
    const hash = date ? txHash(date, amount, kind, label) : ''
    let duplicate = false
    if (!error) {
      duplicate = hashes.has(hash) || seenInFile.has(hash) || loose.has(`${date}|${amount.toFixed(2)}|${kind}`)
      seenInFile.add(hash)
    }
    return {
      include: !error && !duplicate,
      duplicate,
      date: date ?? '',
      label,
      amount,
      kind,
      categoryId: guessCategory(label, kind, cats),
      subcategory: kind === 'expense' ? guessSub(label) : undefined,
      hash,
      error,
    }
  })
}

export function rowsToTransactions(rows: ImportRow[], accountId: string): Array<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>> {
  return rows.filter((r) => r.include && !r.error).map((r) => ({
    kind: r.kind,
    amount: r.amount,
    date: r.date,
    categoryId: r.categoryId,
    subcategory: r.subcategory,
    accountId,
    description: r.label,
    paymentMethod: 'carte',
    importHash: r.hash,
  }))
}

export function exportTransactionsCsv(data: AppData) {
  const cats = new Map(data.categories.map((c) => [c.id, c.name]))
  const accs = new Map(data.accounts.map((a) => [a.id, a.name]))
  const rows = alive(data.transactions).sort((a, b) => b.date.localeCompare(a.date)).map((t) => ({
    Date: t.date,
    Type: t.kind === 'expense' ? 'Dépense' : t.reimbursesTxId ? 'Remboursement' : t.kind === 'income' ? 'Revenu' : 'Transfert',
    Montant: (t.kind === 'expense' ? -t.amount : t.amount).toFixed(2).replace('.', ','),
    Catégorie: t.categoryId ? cats.get(t.categoryId) ?? '' : '',
    'Sous-catégorie': t.subcategory ?? '',
    Compte: accs.get(t.accountId) ?? '',
    'Compte destination': t.toAccountId ? accs.get(t.toAccountId) ?? '' : '',
    Description: t.description,
    'Moyen de paiement': t.paymentMethod ?? '',
    Récurrent: t.recurring ? 'oui' : 'non',
  }))
  return '﻿' + Papa.unparse(rows, { delimiter: ';' })
}
