// Droit à l'effacement (RGPD) : supprime les justificatifs, puis le compte.
// Les tables liées sont supprimées en cascade (on delete cascade).
import { admin, json, requireUser } from './_shared/server'

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const user = await requireUser(req)
  if (!user) return json({ error: 'Non authentifié' }, 401)
  const db = admin()
  try {
    const { data: files } = await db.storage.from('receipts').list(user.id, { limit: 1000 })
    if (files?.length) await db.storage.from('receipts').remove(files.map((f) => `${user.id}/${f.name}`))
    await db.from('user_data').delete().eq('user_id', user.id)
    await db.from('push_subscriptions').delete().eq('user_id', user.id)
    await db.from('notification_log').delete().eq('user_id', user.id)
    const { error } = await db.auth.admin.deleteUser(user.id)
    if (error) throw error
    return json({ deleted: true })
  } catch (e) {
    console.error(e)
    return json({ error: 'Suppression impossible' }, 500)
  }
}
