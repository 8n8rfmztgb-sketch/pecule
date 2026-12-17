// Coach IA avancé FACULTATIF. La clé API reste sur le serveur, jamais dans le code :
// GEMINI_API_KEY (Google, prioritaire) ou ANTHROPIC_API_KEY (Claude). AI_MODEL permet de changer de modèle.
// Seul un résumé chiffré, sans nom ni libellé d'opération, est transmis au modèle.
import { admin, env, json, requireUser } from './_shared/server'

const DAILY_LIMIT = 40

const SYSTEM = `Tu es le coach financier intégré à l'application Pécule. Tu réponds en français, en tutoyant, de façon chaleureuse, concrète et non culpabilisante.
Règles :
- Appuie chaque conseil sur les chiffres fournis dans le résumé (cite les montants en euros, format français).
- Sois bref : 120 mots maximum, phrases courtes, éventuellement une courte liste.
- Ne recommande jamais de produit financier spécifique ni d'investissement risqué ; tu n'es pas conseiller en investissement.
- Si une information manque, dis-le simplement et propose de la renseigner dans l'application.
- Mets en gras (avec **) le chiffre clé de ta réponse.`

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const geminiKey = env('GEMINI_API_KEY', false)
  const key = env('ANTHROPIC_API_KEY', false)
  if (!geminiKey && !key) return json({ error: "L'IA avancée n'est pas configurée sur le serveur." }, 503)
  const user = await requireUser(req)
  if (!user) return json({ error: 'Non authentifié' }, 401)

  let body: any
  try { body = await req.json() } catch { return json({ error: 'Requête invalide' }, 400) }
  const question = String(body?.question ?? '').slice(0, 500).trim()
  if (!question) return json({ error: 'Question vide' }, 400)
  const summary = JSON.stringify(body?.summary ?? {}).slice(0, 12000)
  const history = Array.isArray(body?.history) ? body.history.slice(-8) : []

  // Limitation quotidienne par utilisateur
  const db = admin()
  const day = new Date().toISOString().slice(0, 10)
  const { data: usage } = await db.from('ai_usage').select('count').eq('user_id', user.id).eq('day', day).maybeSingle()
  if ((usage?.count ?? 0) >= DAILY_LIMIT) return json({ error: 'Limite quotidienne atteinte' }, 429)
  await db.from('ai_usage').upsert({ user_id: user.id, day, count: (usage?.count ?? 0) + 1 })

  const messages = [
    ...history
      .filter((m: any) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(0, -1)
      .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 1500) })),
    { role: 'user', content: `Résumé de ma situation financière (JSON) :\n${summary}\n\nMa question : ${question}` },
  ]
  // L'API exige que la conversation commence par un message utilisateur
  while (messages.length && messages[0].role !== 'user') messages.shift()

  let answer = ''
  if (geminiKey) {
    const ask = (model: string) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: messages.map((m: any) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: 2048, temperature: 0.6 },
      }),
    })
    let r = await ask(env('AI_MODEL', false) || 'gemini-3.8-flash')
    if (r.status === 404) r = await ask('gemini-flash-latest') // modèle renommé : repli sur le dernier Flash
    if (!r.ok) {
      console.error('Erreur IA (Gemini)', r.status, (await r.text()).slice(0, 500))
      return json({ error: r.status === 429 ? 'L’IA est très demandée, réessaie dans une minute.' : "Le service d'IA est momentanément indisponible." }, 502)
    }
    const out = await r.json()
    answer = (out.candidates?.[0]?.content?.parts ?? []).filter((p: any) => typeof p.text === 'string' && !p.thought).map((p: any) => p.text).join('').trim()
  } else {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key!, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: env('AI_MODEL', false) || 'claude-haiku-5-5', max_tokens: 600, system: SYSTEM, messages }),
    })
    if (!r.ok) {
      console.error('Erreur IA', r.status, await r.text())
      return json({ error: "Le service d'IA est momentanément indisponible." }, 502)
    }
    const out = await r.json()
    answer = (out.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim()
  }
  return json({ answer: answer || "Je n'ai pas pu formuler de réponse." })
}
