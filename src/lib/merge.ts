// Fusion de deux états (local / distant) pour la synchronisation multi-appareils.
// Règle : pour chaque entité (même identifiant), la version modifiée le plus
// récemment l'emporte. Les suppressions sont propagées grâce aux "tombstones".

import type { AppData, CollectionKey, Entity } from './types'
import { DATA_VERSION, defaultNotifPrefs, defaultSettings } from './defaults'

export const COLLECTIONS: CollectionKey[] = ['accounts', 'categories', 'transactions', 'recurrings', 'budgets', 'goals', 'challenges', 'notifications', 'ious', 'wishes', 'scenarios']

function mergeList<T extends Entity>(a: T[] = [], b: T[] = []): T[] {
  const map = new Map<string, T>()
  for (const x of a) map.set(x.id, x)
  for (const y of b) {
    const x = map.get(y.id)
    if (!x || (y.updatedAt ?? '') > (x.updatedAt ?? '')) map.set(y.id, y)
  }
  return [...map.values()]
}

export function mergeData(local: AppData, remote: AppData): AppData {
  const out = { ...local } as AppData
  for (const k of COLLECTIONS) (out as any)[k] = mergeList((local as any)[k], (remote as any)[k])
  // notifications : dédoublonnage par clé
  const seen = new Map<string, any>()
  for (const n of out.notifications) {
    const prev = seen.get(n.key)
    if (!prev || n.updatedAt > prev.updatedAt) seen.set(n.key, n)
  }
  out.notifications = [...seen.values()]
  out.settings = mergeSettings(local.settings, remote.settings)
  out.ownerId = local.ownerId ?? remote.ownerId
  out.version = Math.max(local.version ?? 1, remote.version ?? 1)
  return migrate(out)
}

/** Réglages fusionnés un par un : changer le thème sur un appareil n'efface plus un autre réglage changé ailleurs */
export function mergeSettings(a: AppData['settings'], b: AppData['settings']): AppData['settings'] {
  if (!a) return b
  if (!b) return a
  const newer = (b.updatedAt ?? '') > (a.updatedAt ?? '') ? b : a
  const older = newer === a ? b : a
  const fa = a.fieldUpdatedAt ?? {}, fb = b.fieldUpdatedAt ?? {}
  const out: any = { ...older, ...newer }
  const keys = new Set([...Object.keys(fa), ...Object.keys(fb)])
  for (const k of keys) {
    const ta = fa[k] ?? '', tb = fb[k] ?? ''
    if (ta || tb) out[k] = tb > ta ? (b as any)[k] : (a as any)[k]
  }
  const fu: Record<string, string> = { ...fa }
  for (const [k, v] of Object.entries(fb)) if (!fu[k] || v > fu[k]) fu[k] = v
  out.fieldUpdatedAt = fu
  out.updatedAt = newer.updatedAt
  return out
}

/** Migration / normalisation d'un état chargé (ancienne version, sauvegarde importée…) */
export function migrate(d: Partial<AppData>): AppData {
  const s = { ...defaultSettings(), ...(d.settings ?? {}) }
  s.notif = { ...defaultNotifPrefs(), ...(s.notif ?? {}) }
  s.notif.enabled = { ...defaultNotifPrefs().enabled, ...(s.notif.enabled ?? {}) }
  s.orb = { ...defaultSettings().orb, ...(s.orb ?? {}) }
  s.keyDates = s.keyDates ?? []
  const out: AppData = {
    version: DATA_VERSION,
    accounts: d.accounts ?? [],
    categories: d.categories ?? [],
    transactions: d.transactions ?? [],
    recurrings: d.recurrings ?? [],
    budgets: d.budgets ?? [],
    goals: d.goals ?? [],
    challenges: d.challenges ?? [],
    notifications: (d.notifications ?? []).slice(-300),
    ious: d.ious ?? [],
    wishes: d.wishes ?? [],
    scenarios: d.scenarios ?? [],
    settings: s,
    ...(d.ownerId ? { ownerId: d.ownerId } : {}),
  }
  return out
}

/** Nettoie les éléments supprimés depuis plus d'un an : un appareil resté longtemps hors ligne ne fait pas réapparaître ce qui a été supprimé */
export function compact(d: AppData): AppData {
  const limit = new Date(Date.now() - 365 * 86400000).toISOString()
  const out = { ...d }
  for (const k of COLLECTIONS) (out as any)[k] = (d as any)[k].filter((x: Entity) => !(x.deleted && x.updatedAt < limit))
  return out
}

export function validateBackup(obj: any): obj is AppData {
  return obj && typeof obj === 'object' && Array.isArray(obj.accounts) && Array.isArray(obj.transactions) && obj.settings && typeof obj.settings === 'object'
}
