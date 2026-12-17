// Lecture d'un ticket de caisse par Gemini (Google). Clé GEMINI_API_KEY côté serveur uniquement.
// La photo est envoyée compressée, lue, puis oubliée : elle n'est pas stockée ici.
import { admin, env, json, requireUser } from './_shared/server'

const DAILY_LIMIT = 40
const realDate = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d

const PROMPT = `Tu lis la photo d'un ticket de caisse ou d'une facture (souvent française).
Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"total": nombre (montant TOTAL payé, TTC, avec point décimal) ou null,
 "currency": code ISO à 3 lettres (EUR par défaut),
 "date": "AAAA-MM-JJ" ou null,
 "merchant": nom court du magasin ou null,
 "category": une valeur parmi ["Courses","Restaurants","Transport","Voiture","Shopping","Santé","Loisirs","Sport","Voyages","Téléphone","Abonnements","Autres"] ou null}
Si la photo n'est pas un ticket lisible, mets total à null.`

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const key = env('GEMINI_API_KEY', false)
  if (!key) return json({ error: "La lecture des tickets n'est pas configurée sur le serveur." }, 503)
  const user = await requireUser(req)
  if (!user) return json({ error: 'Connecte-toi à ton compte pour scanner un ticket.' }, 401)

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }
  const image = String(body?.image ?? '')
  const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(body?.mime) ? body.mime : 'image/jpeg'
  if (!image || image.length > 3_000_000 || !/^[A-Za-z0-9+/=]+$/.test(image)) return json({ error: 'Photo invalide ou trop lourde' }, 400)

  const db = admin()
  const day = new Date().toISOString().slice(0, 10)
  const { data: usage } = await db.from('ai_usage').select('count').eq('user_id', user.id).eq('day', day).maybeSingle()
  if ((usage?.count ?? 0) >= DAILY_LIMIT) return json({ error: 'Limite quotidienne atteinte' }, 429)
  await db.from('ai_usage').upsert({ user_id: user.id, day, count: (usage?.count ?? 0) + 1 })

  const ask = (model: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: image } }, { text: PROMPT }] }],
      generationConfig: { maxOutputTokens: 2048, temperature: 0, responseMimeType: 'application/json' },
    }),
  })
  let r = await ask(env('AI_MODEL', false) || 'gemini-3.8-flash')
  if (r.status === 404) r = await ask('gemini-flash-latest')
  if (!r.ok) {
    console.error('Erreur scan (Gemini)', r.status, (await r.text()).slice(0, 500))
    return json({ error: r.status === 429 ? 'Service très demandé, réessaie dans une minute.' : 'Lecture du ticket indisponible pour le moment.' }, 502)
  }
  const out = await r.json()
  const text = (out.candidates?.[0]?.content?.parts ?? []).filter((p: any) => typeof p.text === 'string' && !p.thought).map((p: any) => p.text).join('')
  let parsed: any = null
  try { parsed = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()) } catch { /* */ }
  if (!parsed) return json({ error: 'Ticket illisible, essaie une photo plus nette.' }, 422)
  const total = Number(parsed.total)
  return json({
    total: Number.isFinite(total) && total > 0 && total < 100000 ? Math.round(total * 100) / 100 : null,
    currency: /^[A-Z]{3}$/.test(parsed.currency ?? '') ? parsed.currency : 'EUR',
    date: realDate(parsed.date) ? parsed.date : null,
    merchant: typeof parsed.merchant === 'string' ? parsed.merchant.slice(0, 60) : null,
    category: typeof parsed.category === 'string' ? parsed.category.slice(0, 30) : null,
  })
}
