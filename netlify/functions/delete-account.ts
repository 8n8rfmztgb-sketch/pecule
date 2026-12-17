// Droit à l'effacement (RGPD) : supprime les justificatifs, chaque table, puis le compte.
// Chaque étape est vérifiée ; la suppression n'est confirmée qu'une fois tout réussi.
// En cas d'échec, l'étape en cause est indiquée (sans aucune donnée personnelle) et l'opération peut être relancée.
import { admin, json, requireUser } from './_shared/server'

export default async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée' }, 405)
  const user = await requireUser(req)
  if (!user) return json({ error: 'Non authentifié' }, 401)
  const db = admin()
  let step = 'justificatifs'
  try {
    // Photos : par paquets de 1 000 jusqu'à ce qu'il n'en reste plus
    for (let round = 0; round < 50; round++) {
      const { data: files, error } = await db.storage.from('receipts').list(user.id, { limit: 1000 })
      if (error) throw error
      if (!files?.length) break
      const { error: rmErr } = await db.storage.from('receipts').remove(files.map((f) => `${user.id}/${f.name}`))
      if (rmErr) throw rmErr
    }
    for (const table of ['user_backups', 'user_data', 'push_subscriptions', 'notification_log', 'ai_usage']) {
      step = table
      const { error } = await db.from(table).delete().eq('user_id', user.id)
      if (error && !/does not exist|relation/i.test(error.message)) throw error
    }
    step = 'compte'
    const { error } = await db.auth.admin.deleteUser(user.id)
    if (error) throw error
    return json({ deleted: true })
  } catch (e: any) {
    console.error('Suppression interrompue à l’étape', step, e?.message ?? '')
    return json({ error: `Suppression interrompue (${step}). Réessaie : ce qui est déjà effacé ne revient pas.` }, 500)
  }
}
