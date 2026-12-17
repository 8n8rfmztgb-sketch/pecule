// Utilitaires serveur partagés (exécutés uniquement dans les fonctions Netlify).
// Les clés secrètes proviennent des variables d'environnement Netlify, jamais du code client.
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

export function env(name: string, required = true) {
  const v = process.env[name]
  if (!v && required) throw new Error(`Variable d'environnement manquante : ${name}`)
  return v ?? ''
}

export function admin() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } })
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

/** Vérifie le jeton Supabase envoyé par l'application et renvoie l'utilisateur */
export async function requireUser(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return null
  const { data, error } = await admin().auth.getUser(token)
  if (error || !data.user) return null
  return data.user
}

let vapidReady = false
export function push() {
  if (!vapidReady) {
    webpush.setVapidDetails(env('VAPID_SUBJECT', false) || 'mailto:admin@example.com', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'))
    vapidReady = true
  }
  return webpush
}

export interface SubRow { id: number; user_id: string; endpoint: string; p256dh: string; auth: string; timezone: string }

/** Envoie une notification à un abonnement ; renvoie false si l'abonnement a expiré (à supprimer) */
/** Envoi d'une notification : 'ok', 'gone' (abonnement expiré, à supprimer) ou 'failed' (erreur passagère, une nouvelle tentative) */
export async function sendTo(sub: SubRow, payload: { title: string; body: string; url?: string; tag?: string }): Promise<'ok' | 'gone' | 'failed'> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await push().sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 12, urgency: 'normal' })
      return 'ok'
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) return 'gone'
      console.error('Échec push', e?.statusCode)
      if (attempt === 0) await new Promise((r) => setTimeout(r, 800))
    }
  }
  return 'failed'
}

/** Date (AAAA-MM-JJ) et heure locales dans le fuseau de l'utilisateur */
export function localNow(tz: string) {
  const parts = new Intl.DateTimeFormat('fr-CA', { timeZone: tz || 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

/**
 * Réserve un appel IA d'un seul coup dans la base (fonction consume_ai_quota) : pas de dépassement
 * avec des requêtes simultanées, et refus si la base ne répond pas (le quota ne saute jamais).
 * Renvoie le nombre d'appels restants aujourd'hui, ou un message d'erreur.
 */
export async function reserveAiCall(userId: string): Promise<{ ok: true; left: number } | { ok: false; status: number; error: string }> {
  const daily = Number(env('AI_DAILY_LIMIT', false) || 40)
  const perMinute = Number(env('AI_MINUTE_LIMIT', false) || 5)
  const global = Number(env('AI_GLOBAL_DAILY_LIMIT', false) || 500)
  const db = admin()
  const { data, error } = await db.rpc('consume_ai_quota', { p_user: userId, p_daily: daily, p_minute: perMinute, p_global: global })
  if (error) {
    // Fonction pas encore installée : ancien mode (lecture puis écriture), mais toujours refus si la base répond mal
    if (/consume_ai_quota|PGRST202|does not exist/i.test(`${error.code} ${error.message}`)) {
      const day = new Date().toISOString().slice(0, 10)
      const { data: usage, error: rErr } = await db.from('ai_usage').select('count').eq('user_id', userId).eq('day', day).maybeSingle()
      if (rErr) return { ok: false, status: 503, error: 'Service momentanément indisponible.' }
      const count = usage?.count ?? 0
      if (count >= daily) return { ok: false, status: 429, error: 'Limite quotidienne atteinte : le coach local reste disponible.' }
      const { error: wErr } = await db.from('ai_usage').upsert({ user_id: userId, day, count: count + 1 })
      if (wErr) return { ok: false, status: 503, error: 'Service momentanément indisponible.' }
      return { ok: true, left: daily - count - 1 }
    }
    console.error('Quota IA indisponible', error.code)
    return { ok: false, status: 503, error: 'Service momentanément indisponible.' }
  }
  if (data === -2) return { ok: false, status: 429, error: 'L’IA a atteint sa limite du jour pour tout le monde : réessaie demain.' }
  if (data === -1) return { ok: false, status: 429, error: 'Trop de demandes : attends une minute, ou reviens demain si la limite du jour est atteinte. Le coach local reste disponible.' }
  return { ok: true, left: Number(data) }
}
