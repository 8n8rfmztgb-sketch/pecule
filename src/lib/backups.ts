// Sauvegardes automatiques : une copie par jour, 7 jours gardés.
// Sur l'appareil (toujours) et dans le cloud (si la table user_backups existe).
// Une restauration réécrit chaque élément avec une date récente pour qu'elle
// l'emporte à la synchronisation, et marque comme supprimé ce qui n'existait pas encore.

import { get as idbGet, set as idbSet, del as idbDel, keys as idbKeys } from 'idb-keyval'
import { supabase } from './supabase'
import { COLLECTIONS, migrate } from './merge'
import type { AppData, Entity } from './types'
import { nowIso } from './utils'

const KEEP = 7
const prefix = 'backup:'
const dayOf = (d = new Date()) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}

export interface BackupInfo { day: string; local: boolean; cloud: boolean }

async function cloudUser() {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user ?? null
}

/** Copie du jour (au plus une fois par jour, sauf si force) */
export async function runDailyBackup(data: AppData, force = false) {
  try { if (localStorage.getItem('pecule-demo') === '1') return } catch { /* */ }
  const day = dayOf()
  const key = prefix + day
  const existing = await idbGet(key).catch(() => undefined)
  if (existing && !force) return
  await idbSet(key, data).catch(() => {})
  // Ne garder que les 7 derniers jours sur l'appareil
  const all = (await idbKeys().catch(() => [])).map(String).filter((k) => /^backup:\d{4}-\d{2}-\d{2}$/.test(k)).sort()
  for (const k of all.slice(0, Math.max(0, all.length - KEEP))) await idbDel(k).catch(() => {})
  const user = await cloudUser()
  if (!user || !supabase) return
  const { error } = await supabase.from('user_backups').upsert({ user_id: user.id, day, data })
  if (error) return // table absente : sauvegarde sur l'appareil seulement
  const { data: rows } = await supabase.from('user_backups').select('day').eq('user_id', user.id).order('day', { ascending: false })
  const old = (rows ?? []).slice(KEEP).map((r) => r.day)
  if (old.length) await supabase.from('user_backups').delete().eq('user_id', user.id).in('day', old)
}

/** Sauvegardes disponibles, de la plus récente à la plus ancienne */
export async function listBackups(): Promise<BackupInfo[]> {
  const map = new Map<string, BackupInfo>()
  const local = (await idbKeys().catch(() => [])).map(String).filter((k) => /^backup:\d{4}-\d{2}-\d{2}$/.test(k))
  for (const k of local) map.set(k.slice(prefix.length), { day: k.slice(prefix.length), local: true, cloud: false })
  const user = await cloudUser()
  if (user && supabase) {
    const { data: rows } = await supabase.from('user_backups').select('day').eq('user_id', user.id)
    for (const r of rows ?? []) map.set(r.day, { ...(map.get(r.day) ?? { day: r.day, local: false }), cloud: true })
  }
  return [...map.values()].sort((a, b) => b.day.localeCompare(a.day))
}

export async function loadBackup(day: string): Promise<AppData | null> {
  const local = await idbGet<AppData>(prefix + day).catch(() => undefined)
  if (local) return local
  const user = await cloudUser()
  if (!user || !supabase) return null
  const { data } = await supabase.from('user_backups').select('data').eq('user_id', user.id).eq('day', day).maybeSingle()
  return (data?.data as AppData) ?? null
}

/**
 * Prépare l'état restauré : chaque élément de la sauvegarde reprend une date récente,
 * et tout élément créé après la sauvegarde est marqué supprimé (récupérable par une nouvelle restauration).
 */
export function buildRestored(current: AppData, snapshot: AppData, t = nowIso()): AppData {
  const snap = migrate(snapshot)
  const out: any = { ...snap, ownerId: current.ownerId ?? snap.ownerId }
  for (const k of COLLECTIONS) {
    const keep = new Map<string, Entity>(((snap as any)[k] as Entity[]).map((x) => [x.id, { ...x, updatedAt: t }]))
    for (const x of (current as any)[k] as Entity[]) if (!keep.has(x.id)) keep.set(x.id, { ...x, deleted: true, updatedAt: t })
    out[k] = [...keep.values()]
  }
  const fu = Object.fromEntries(Object.keys(snap.settings).map((k) => [k, t]))
  out.settings = { ...snap.settings, updatedAt: t, fieldUpdatedAt: fu }
  return out as AppData
}
