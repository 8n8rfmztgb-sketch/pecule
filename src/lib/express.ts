// Saisie express : « café 3,50 », « courses 42 hier », « +900 salaire le 3 ».
// Tout est analysé sur le téléphone, sans IA. Rien n'est enregistré sans validation.
import type { Category, DateStr } from './types'
import { guessCategory, guessSub } from './csv'
import { addDays, today } from './utils'

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

export interface Express { amount?: number; kind: 'expense' | 'income'; date: DateStr; label: string; categoryId?: string; subcategory?: string }

export function parseExpress(text: string, categories: Category[], ref: DateStr = today()): Express {
  let s = ` ${text.toLowerCase().trim()} `
  let kind: 'expense' | 'income' = 'expense'
  if (/^\s*\+/.test(s) || /\b(reçu|recu|salaire|remboursé|rembourse|virement reçu)\b/.test(s)) kind = 'income'
  s = s.replace(/^\s*[+-]/, ' ')
  let date = ref
  const take = (re: RegExp) => { const m = s.match(re); if (m) s = s.replace(m[0], ' '); return m }
  if (take(/\bavant[- ]hier\b/)) date = addDays(ref, -2)
  else if (take(/\bhier\b/)) date = addDays(ref, -1)
  else if (take(/\baujourd'?hui\b|\bauj\b/)) date = ref
  else {
    const wd = take(new RegExp(`\\b(${DAYS.join('|')})( dernier)?\\b`))
    if (wd) {
      const target = DAYS.indexOf(wd[1])
      const cur = new Date(ref + 'T12:00:00Z').getUTCDay()
      date = addDays(ref, -(((cur - target) + 7) % 7 || 7))
    } else {
      const dm = take(/\ble (\d{1,2})(?:\/(\d{1,2}))?\b/)
      if (dm) {
        const [y, m] = ref.split('-').map(Number)
        let mm = dm[2] ? Number(dm[2]) : m, yy = y
        const dd = Number(dm[1])
        let cand = `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
        if (!dm[2] && cand > ref) { mm = m - 1 || 12; yy = m === 1 ? y - 1 : y; cand = `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}` }
        if (dm[2] && cand > ref) cand = `${y - 1}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
        const ok = !Number.isNaN(Date.parse(cand + 'T12:00:00Z')) && new Date(cand + 'T12:00:00Z').toISOString().slice(0, 10) === cand
        if (dd >= 1 && dd <= 31 && ok) date = cand
      }
    }
  }
  let amount: number | undefined
  const am = take(/(\d{1,6}(?:[.,]\d{1,2})?)\s*(€|eur|euros?)?(?=\s|$)/)
  if (am) amount = Math.round(Number(am[1].replace(',', '.')) * 100) / 100
  const label = s.replace(/\s+/g, ' ').trim()
  const nice = label ? label.charAt(0).toUpperCase() + label.slice(1) : ''
  const categoryId = label ? guessCategory(label, kind, categories) : undefined
  const subcategory = label && kind === 'expense' ? guessSub(label) : undefined
  return { amount: amount && amount > 0 ? amount : undefined, kind, date, label: nice, categoryId, subcategory }
}
