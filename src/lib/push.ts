// Notifications : Web Push réel (serveur → appareil, même application fermée)
// + moteur local quand l'application est ouverte.

import { computeAlerts } from './alerts'
import { toDateStr } from './utils'
import { useStore } from './store'
import { VAPID_PUBLIC_KEY, cloudConfigured, supabase } from './supabase'

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export type PushStatus =
  | 'unsupported'
  | 'needs-install'
  | 'not-configured'
  | 'needs-login'
  | 'default'
  | 'denied'
  | 'subscribed'

function b64ToUint8(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const b = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

export async function getPushStatus(): Promise<PushStatus> {
  if (isIOS() && !isStandalone()) return 'needs-install'
  if (!pushSupported()) return 'unsupported'
  if (!cloudConfigured || !VAPID_PUBLIC_KEY) return 'not-configured'
  if (Notification.permission === 'denied') return 'denied'
  const { data } = await supabase!.auth.getSession()
  if (!data.session) return 'needs-login'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub ? 'subscribed' : 'default'
}

/** Doit être appelé depuis un geste utilisateur (exigence iOS) */
export async function enablePush(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'default'
  if (!cloudConfigured || !VAPID_PUBLIC_KEY || !supabase) return 'not-configured'
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  if (!user) return 'needs-login'
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY) })
  const json = sub.toJSON()
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const { error } = await supabase.from('push_subscriptions').upsert(
    { user_id: user.id, endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, timezone: tz, user_agent: navigator.userAgent.slice(0, 200), updated_at: new Date().toISOString() },
    { onConflict: 'endpoint' },
  )
  if (error) throw error
  return 'subscribed'
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
}

/**
 * Déconnexion propre : le téléphone est désabonné des notifications de ce compte
 * (même hors connexion : l'abonnement est annulé sur l'appareil, le serveur l'oubliera au prochain envoi),
 * puis la synchronisation en cours est annulée et la session fermée.
 */
export async function signOutClean() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) {
      if (supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint).then(() => {}, () => {})
      await sub.unsubscribe().catch(() => {})
    }
  } catch { /* */ }
  const { cancelSync } = await import('./sync')
  cancelSync()
  if (supabase) await supabase.auth.signOut().catch(() => {})
}

/** Envoie une notification de test via le serveur (preuve que le push fonctionne de bout en bout) */
export async function sendTestPush() {
  const { authedFetch } = await import('./supabase')
  const r = await authedFetch('push-test', { method: 'POST' })
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error || 'Échec de l’envoi du test')
}

/** Affiche une notification système locale (application ouverte ou en arrière-plan récent) */
async function showLocal(title: string, body: string, url: string, tag: string) {
  if (!pushSupported() || Notification.permission !== 'granted') return
  const reg = await navigator.serviceWorker.getRegistration()
  await reg?.showNotification(title, { body, tag, icon: './icons/icon-192.png', badge: './icons/badge-96.png', data: { url } })
}

/** Évalue les alertes localement et alimente le centre de notifications */
export async function runLocalAlerts() {
  const st = useStore.getState()
  if (!st.data?.settings.onboarded) return
  try { if (localStorage.getItem('pecule-demo') === '1') return } catch { /* */ } // pas d'alerte sur des données d'exemple
  const now = new Date()
  const alerts = computeAlerts(st.data, { date: toDateStr(now), hour: now.getHours() })
  const fresh = st.addAlerts(alerts)
  if (!fresh.length) return
  const subscribed = (await getPushStatus().catch(() => 'default')) === 'subscribed'
  // Si le push serveur est actif, c'est lui qui envoie les notifications système (pas de doublon).
  for (const a of fresh.slice(0, 3)) {
    if (document.visibilityState === 'visible') st.toast(a.title, a.type === 'budget_over' || a.type === 'low_balance' ? 'error' : 'info')
    else if (!subscribed) await (st.data.settings.notif.discreet ? showLocal('Pécule', 'Tu as une nouvelle alerte. Ouvre l’app pour la voir.', a.url, a.key) : showLocal(a.title, a.body, a.url, a.key))
  }
}

let loop: ReturnType<typeof setInterval> | undefined
export function startLocalAlerts() {
  clearInterval(loop)
  setTimeout(() => void runLocalAlerts(), 2500)
  loop = setInterval(() => void runLocalAlerts(), 5 * 60 * 1000)
}
