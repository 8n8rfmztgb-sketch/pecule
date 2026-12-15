// Envoie une notification de test à tous les appareils de l'utilisateur connecté.
import { admin, json, requireUser, sendTo, type SubRow } from './_shared/server'

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const user = await requireUser(req)
  if (!user) return json({ error: 'Non authentifié' }, 401)
  const db = admin()
  const { data: subs } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, timezone').eq('user_id', user.id)
  if (!subs?.length) return json({ error: 'Aucun appareil abonné' }, 404)
  let ok = 0
  for (const s of subs as SubRow[]) {
    const alive = await sendTo(s, { title: 'Pécule 🔔', body: 'Les notifications fonctionnent : tu seras prévenu avant chaque prélèvement.', url: '/notifications', tag: 'test' })
    if (alive) ok++
    else await db.from('push_subscriptions').delete().eq('id', s.id)
  }
  return json({ sent: ok })
}
