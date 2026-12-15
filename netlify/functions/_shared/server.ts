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
export async function sendTo(sub: SubRow, payload: { title: string; body: string; url?: string; tag?: string }) {
  try {
    await push().sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 12, urgency: 'normal' })
    return true
  } catch (e: any) {
    if (e?.statusCode === 404 || e?.statusCode === 410) return false
    console.error('Échec push', e?.statusCode, e?.body)
    return true
  }
}

/** Date (AAAA-MM-JJ) et heure locales dans le fuseau de l'utilisateur */
export function localNow(tz: string) {
  const parts = new Intl.DateTimeFormat('fr-CA', { timeZone: tz || 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}
