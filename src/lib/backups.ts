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

const scopeOf = (d: AppData | null | undefined) => d?.ownerId ?? 'local'
const keyOf = (scope: string, day: string) => `${prefix}${scope}:${day}`
const KEY_RE = /^backup:([^:]+):(\d{4}-\d{2}-\d{2})$/
const STATUS = 'pecule-backup-status'

export interface BackupStatus { localDay?: string; cloudDay?: string; cloudError?: string }
export function backupStatus(): BackupStatus { try { return JSON.parse(localStorage.getItem(STATUS) || '{}') } catch { return {} } }
const setStatus = (p: Partial<BackupStatus>) => { try { localStorage.setItem(STATUS, JSON.stringify({ ...backupStatus(), ...p })) } catch { /* */ } }

/** Les anciennes sauvegardes (communes à tous les comptes) sont rangées sous leur propre compte */
async function migrateOldKeys() {
  const old = (await idbKeys().catch(() => [])).map(String).filter((k) => /^backup:\d{4}-\d{2}-\d{2}$/.test(k))
  for (const k of old) {
    const d = await idbGet<AppData>(k).catch(() => undefined)
    if (d) await idbSet(keyOf(scopeOf(d), k.slice(prefix.length)), d).catch(() => {})
    await idbDel(k).catch(() => {})
  }
}

/** Copie du jour : sur l'appareil (une fois par jour) et dans le cloud (retentée tant qu'elle n'a pas réussi ce jour-là) */
export async function runDailyBackup(data: AppData, force = false) {
  try { if (localStorage.getItem('pecule-demo') === '1') return } catch { /* */ }
  await migrateOldKeys()
  const day = dayOf()
  const scope = scopeOf(data)
  const key = keyOf(scope, day)
  const existing = await idbGet(key).catch(() => undefined)
  if (!existing || force) {
    await idbSet(key, data).then(() => setStatus({ localDay: day })).catch(() => {})
    const all = (await idbKeys().catch(() => [])).map(String).filter((k) => KEY_RE.exec(k)?.[1] === scope).sort()
    for (const k of all.slice(0, Math.max(0, all.length - KEEP))) await idbDel(k).catch(() => {})
  }
  const user = await cloudUser()
  if (!user || !supabase || data.ownerId !== user.id) return
  if (!force && backupStatus().cloudDay === day) return
  const { error } = await supabase.from('user_backups').upsert({ user_id: user.id, day, data })
  if (error) { setStatus({ cloudError: error.message }); return }
  setStatus({ cloudDay: day, cloudError: '' })
  const { data: rows } = await supabase.from('user_backups').select('day').eq('user_id', user.id).order('day', { ascending: false })
  const old = (rows ?? []).slice(KEEP).map((r) => r.day)
  if (old.length) await supabase.from('user_backups').delete().eq('user_id', user.id).in('day', old)
}

/** Sauvegardes du compte actuel, de la plus récente à la plus ancienne */
export async function listBackups(current: AppData | null): Promise<BackupInfo[]> {
  await migrateOldKeys()
  const scope = scopeOf(current)
  const map = new Map<string, BackupInfo>()
  for (const k of (await idbKeys().catch(() => [])).map(String)) {
    const m = KEY_RE.exec(k)
    if (m && m[1] === scope) map.set(m[2], { day: m[2], local: true, cloud: false })
  }
  const user = await cloudUser()
  if (user && supabase && current?.ownerId === user.id) {
    const { data: rows } = await supabase.from('user_backups').select('day').eq('user_id', user.id)
    for (const r of rows ?? []) map.set(r.day, { ...(map.get(r.day) ?? { day: r.day, local: false }), cloud: true })
  }
  return [...map.values()].sort((a, b) => b.day.localeCompare(a.day))
}

export async function loadBackup(day: string, current: AppData | null): Promise<AppData | null> {
  const scope = scopeOf(current)
  let snap = await idbGet<AppData>(keyOf(scope, day)).catch(() => undefined)
  if (!snap) {
    const user = await cloudUser()
    if (user && supabase && current?.ownerId === user.id) {
      const { data } = await supabase.from('user_backups').select('data').eq('user_id', user.id).eq('day', day).maybeSingle()
      snap = (data?.data as AppData) ?? undefined
    }
  }
  if (!snap) return null
  // Jamais la sauvegarde d'un autre compte
  if (snap.ownerId && current?.ownerId && snap.ownerId !== current.ownerId) return null
  return snap
}

/**
 * Prépare l'état restauré : chaque élément de la sauvegarde reprend une date récente,
 * et tout élément créé après la sauvegarde est marqué supprimé (récupérable par une nouvelle restauration).
 */
export function buildRestored(current: AppData, snapshot: AppData, t = nowIso()): AppData {
  const snap = migrate(snapshot)
  if (snap.ownerId && current.ownerId && snap.ownerId !== current.ownerId) throw new Error('Cette sauvegarde appartient à un autre compte')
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
