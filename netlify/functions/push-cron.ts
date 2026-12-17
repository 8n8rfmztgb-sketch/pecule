// Fonction planifiée (4 fois par jour) : calcule les alertes de chaque utilisateur
// avec le même moteur que l'application, puis envoie les notifications push.
import type { Config } from '@netlify/functions'
import { admin, env, localNow, sendTo, type SubRow } from './_shared/server'
import { computeAlerts } from '../../src/lib/alerts'
import { migrate } from '../../src/lib/merge'

const MAX_PER_RUN = 3

// Une fonction planifiée ne peut pas être appelée par son adresse web en production.
// Sans les clés des notifications (VAPID), elle s'arrête tout de suite : presque aucun crédit consommé.
export default async () => {
  if (!env('VAPID_PRIVATE_KEY', false) || !env('VAPID_PUBLIC_KEY', false)) return new Response('Notifications non configurées', { status: 200 })
  const db = admin()
  const { data: subs, error } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, timezone')
  if (error) { console.error(error); return new Response('erreur', { status: 500 }) }
  const byUser = new Map<string, SubRow[]>()
  for (const s of (subs ?? []) as SubRow[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])

  let sent = 0
  for (const [userId, list] of byUser) {
    try {
      const { data: row } = await db.from('user_data').select('data').eq('user_id', userId).maybeSingle()
      if (!row?.data) continue
      const appData = migrate(row.data)
      if (!appData.settings.onboarded) continue
      const now = localNow(list[0].timezone)
      const alerts = computeAlerts(appData, now)
      if (!alerts.length) continue

      const { data: logged } = await db.from('notification_log').select('key').eq('user_id', userId).in('key', alerts.map((a) => a.key))
      const already = new Set([...(logged ?? []).map((l) => l.key), ...appData.notifications.map((n) => n.key)])
      const fresh = alerts.filter((a) => !already.has(a.key)).slice(0, MAX_PER_RUN)

      for (const a of fresh) {
        // Réserve la clé AVANT l'envoi : jamais de doublon même si deux exécutions se chevauchent
        const { error: insErr } = await db.from('notification_log').insert({ user_id: userId, key: a.key, type: a.type, title: a.title, body: a.body, url: a.url })
        if (insErr) continue
        // Mode discret : rien de personnel sur l'écran verrouillé, le détail reste dans l'app
        const discreet = Boolean((appData.settings.notif as any).discreet)
        const payload = discreet ? { title: 'Pécule', body: 'Tu as une nouvelle alerte. Ouvre l’app pour la voir.', url: a.url, tag: a.key } : { title: a.title, body: a.body, url: a.url, tag: a.key }
        let delivered = 0
        for (const s of list) {
          const r = await sendTo(s, payload)
          if (r === 'ok') delivered++
          else if (r === 'gone') await db.from('push_subscriptions').delete().eq('id', s.id)
        }
        // Aucun appareil atteint : la clé est libérée pour réessayer à la prochaine exécution
        if (!delivered) { await db.from('notification_log').delete().eq('user_id', userId).eq('key', a.key); continue }
        sent++
      }
    } catch (e) {
      console.error('Utilisateur ignoré', userId, e)
    }
  }
  // Purge de l'historique serveur de plus de 120 jours
  await db.from('notification_log').delete().lt('sent_at', new Date(Date.now() - 120 * 86400000).toISOString())
  return new Response(JSON.stringify({ users: byUser.size, sent }), { headers: { 'Content-Type': 'application/json' } })
}

// 7 h, 12 h, 17 h et 20 h à Paris en hiver (heures UTC) : 4 passages par jour au lieu de 24, pour économiser les crédits
export const config: Config = { schedule: '0 6,11,16,19 * * *' }
