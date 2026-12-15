// Fusion de deux états (local / distant) pour la synchronisation multi-appareils.
// Règle : pour chaque entité (même identifiant), la version modifiée le plus
// récemment l'emporte. Les suppressions sont propagées grâce aux "tombstones".

import type { AppData, CollectionKey, Entity } from './types'
import { DATA_VERSION, defaultNotifPrefs, defaultSettings } from './defaults'

export const COLLECTIONS: CollectionKey[] = ['accounts', 'categories', 'transactions', 'recurrings', 'budgets', 'goals', 'challenges', 'notifications', 'ious']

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
  out.settings = (remote.settings?.updatedAt ?? '') > (local.settings?.updatedAt ?? '') ? remote.settings : local.settings
  out.version = Math.max(local.version ?? 1, remote.version ?? 1)
  return migrate(out)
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
    settings: s,
  }
  return out
}

/** Nettoie les éléments supprimés depuis plus de 90 jours (taille de la sauvegarde) */
export function compact(d: AppData): AppData {
  const limit = new Date(Date.now() - 90 * 86400000).toISOString()
  const out = { ...d }
  for (const k of COLLECTIONS) (out as any)[k] = (d as any)[k].filter((x: Entity) => !(x.deleted && x.updatedAt < limit))
  return out
}

export function validateBackup(obj: any): obj is AppData {
  return obj && typeof obj === 'object' && Array.isArray(obj.accounts) && Array.isArray(obj.transactions) && obj.settings && typeof obj.settings === 'object'
}
