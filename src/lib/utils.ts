import type { DateStr } from './types'

// ---------- Identifiants ----------
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}
export const nowIso = () => new Date().toISOString()

// ---------- Arrondis monétaires (en centimes pour éviter les erreurs de flottants) ----------
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const sum = (arr: number[]) => round2(arr.reduce((a, b) => a + Math.round(b * 100), 0) / 100)
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

// ---------- Dates locales (AAAA-MM-JJ, sans fuseau) ----------
export function toDateStr(d: Date): DateStr {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
export function parseDate(s: DateStr): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1, 12) // midi : évite les décalages d'heure d'été
}
export const today = (): DateStr => toDateStr(new Date())
export function addDays(s: DateStr, n: number): DateStr {
  const d = parseDate(s)
  d.setDate(d.getDate() + n)
  return toDateStr(d)
}
export function daysInMonth(y: number, m0: number) {
  return new Date(y, m0 + 1, 0).getDate()
}
/** Ajoute n mois en gardant le jour d'ancrage (31 → dernier jour du mois si besoin) */
export function addMonths(s: DateStr, n: number, anchorDay?: number): DateStr {
  const d = parseDate(s)
  const day = anchorDay ?? d.getDate()
  const total = d.getMonth() + n
  const y = d.getFullYear() + Math.floor(total / 12)
  const m0 = ((total % 12) + 12) % 12
  const dd = Math.min(day, daysInMonth(y, m0))
  return toDateStr(new Date(y, m0, dd, 12))
}
export const monthKey = (s: DateStr) => s.slice(0, 7)
export function monthStart(s: DateStr): DateStr {
  return s.slice(0, 7) + '-01'
}
export function monthEnd(s: DateStr): DateStr {
  const d = parseDate(s)
  return toDateStr(new Date(d.getFullYear(), d.getMonth(), daysInMonth(d.getFullYear(), d.getMonth()), 12))
}
export function shiftMonth(mk: string, n: number): string {
  return addMonths(mk + '-01', n).slice(0, 7)
}
export function diffDays(a: DateStr, b: DateStr): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000)
}
export function monthsBetween(a: DateStr, b: DateStr): number {
  const da = parseDate(a), db = parseDate(b)
  return (db.getFullYear() - da.getFullYear()) * 12 + (db.getMonth() - da.getMonth()) + (db.getDate() - da.getDate()) / 30.44
}
export function startOfWeek(s: DateStr): DateStr {
  const d = parseDate(s)
  const dow = (d.getDay() + 6) % 7 // lundi = 0
  return addDays(s, -dow)
}
export function eachDay(from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = []
  let c = from
  while (c <= to) { out.push(c); c = addDays(c, 1) }
  return out
}

// ---------- Formatage français ----------
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })
const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
export function fmt(n: number, opts?: { decimals?: boolean; sign?: boolean }) {
  const v = Number.isFinite(n) ? n : 0
  const s = (opts?.decimals === false ? eur0 : eur).format(Math.abs(v)).replace(/ /g, ' ')
  if (opts?.sign) return (v > 0 ? '+' : v < 0 ? '−' : '') + s
  return v < 0 ? '−' + s : s
}
export const pct = (n: number, d = 0) => `${(Number.isFinite(n) ? n * 100 : 0).toFixed(d).replace('.', ',')} %`

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const MONTHS_S = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
export const monthName = (mk: string) => {
  const [y, m] = mk.split('-').map(Number)
  return `${MONTHS[m - 1]} ${y}`
}
export const monthShort = (mk: string) => MONTHS_S[Number(mk.split('-')[1]) - 1]
export function fmtDate(s: DateStr, style: 'short' | 'long' | 'day' = 'short') {
  const d = parseDate(s)
  if (style === 'long') return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
  if (style === 'day') return `${d.getDate()} ${MONTHS_S[d.getMonth()]}`
  return `${d.getDate()} ${MONTHS_S[d.getMonth()]} ${d.getFullYear()}`
}
export function relDay(s: DateStr, ref: DateStr = today()) {
  const n = diffDays(ref, s)
  if (n === 0) return "Aujourd'hui"
  if (n === 1) return 'Demain'
  if (n === -1) return 'Hier'
  if (n > 1 && n < 7) return `Dans ${n} jours`
  if (n < -1 && n > -7) return `Il y a ${-n} jours`
  return fmtDate(s, 'day')
}
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export function normalize(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
}
export function plural(n: number, one: string, many: string) {
  return `${n} ${Math.abs(n) >= 2 ? many : one}`
}

/** Analyse un montant saisi à la française : "1 234,56" / "1234.56" / "-12,5 €" */
export function parseAmount(input: string | number): number {
  if (typeof input === 'number') return input
  let s = input.replace(/[€\s  ]/g, '').replace(/[−–]/g, '-')
  if (s.includes(',') && s.includes('.')) {
    // le dernier séparateur est le séparateur décimal
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.')
    else s = s.replace(/,/g, '')
  } else s = s.replace(',', '.')
  const n = parseFloat(s)
  return Number.isFinite(n) ? round2(n) : NaN
}

export async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function hashString(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

/** Date courte en fin de phrase, avec un seul point (« le 16 déc. » et non « le 16 déc.. ») */
export function fmtDayEnd(s: DateStr) {
  const t = fmtDate(s, 'day')
  return t.endsWith('.') ? t : t + '.'
}
