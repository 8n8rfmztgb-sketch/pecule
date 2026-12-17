// Devises : taux du jour de la Banque centrale européenne via frankfurter.app (gratuit, sans clé).
// Mis en cache sur l'appareil ; sans réseau, le dernier taux connu (ou un taux saisi) est utilisé.

export const CURRENCIES = ['EUR', 'AUD', 'USD', 'GBP', 'CHF', 'CAD', 'NZD', 'JPY'] as const
export const CURRENCY_SYMBOL: Record<string, string> = { EUR: '€', AUD: 'A$', USD: '$', GBP: '£', CHF: 'CHF', CAD: 'C$', NZD: 'NZ$', JPY: '¥' }

const key = (c: string) => `pecule-fx-${c}`
export function cachedRate(c: string): { rate: number; day: string } | null {
  try { const v = JSON.parse(localStorage.getItem(key(c)) || 'null'); return v && v.rate > 0 ? v : null } catch { return null }
}

/** Valeur d'une unité de devise en euros (ex. 1 AUD = 0,61 €) */
export async function rateToEur(c: string): Promise<{ rate: number; day: string; live: boolean } | null> {
  if (c === 'EUR') return { rate: 1, day: '', live: true }
  const today = new Date().toISOString().slice(0, 10)
  const cached = cachedRate(c)
  if ((cached as any)?.fetched === today) return { rate: cached!.rate, day: cached!.day, live: true }
  try {
    const r = await fetch(`https://api.frankfurter.app/latest?from=${c}&to=EUR`)
    if (!r.ok) throw new Error()
    const j = await r.json()
    const rate = Number(j?.rates?.EUR)
    if (!(rate > 0)) throw new Error()
    // La BCE publie les jours ouvrés : on garde la vraie date du taux
    const day = /^\d{4}-\d{2}-\d{2}$/.test(j?.date ?? '') ? j.date : today
    const v = { rate, day, fetched: today }
    try { localStorage.setItem(key(c), JSON.stringify(v)) } catch { /* */ }
    return { ...v, live: true }
  } catch {
    return cached ? { rate: cached.rate, day: cached.day, live: false } : null
  }
}

export const lastCurrency = () => { try { return localStorage.getItem('pecule-last-currency') || 'EUR' } catch { return 'EUR' } }
export const rememberCurrency = (c: string) => { try { localStorage.setItem('pecule-last-currency', c) } catch { /* */ } }
