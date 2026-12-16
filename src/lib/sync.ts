// Synchronisation chiffrée en transit (HTTPS) avec Supabase.
// Stratégie "local d'abord" : l'application fonctionne hors connexion,
// puis fusionne avec la copie distante dès que le réseau revient.

import { supabase } from './supabase'
import { onDataChange, useStore } from './store'
import { mergeData, compact } from './merge'
import type { AppData, AppNotification } from './types'
import { nowIso, uid } from './utils'

let timer: ReturnType<typeof setTimeout> | undefined
let running = false
let pendingAgain = false
let started = false

async function currentUserId() {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data.session?.user ?? null
}

export async function syncNow(): Promise<boolean> {
  const st = useStore.getState()
  if (!supabase || !st.data) return false
  if (running) { pendingAgain = true; return false }
  const user = await currentUserId()
  if (!user) { st.setSync('local'); return false }
  // Mode démonstration : rien ne part dans le compte
  try { if (localStorage.getItem('pecule-demo') === '1') return false } catch { /* */ }
  if (!navigator.onLine) { st.setSync('offline', user.email ?? ''); return false }
  // Données d'un autre compte sur cet appareil : on ne fusionne jamais, on demande
  const owner = useStore.getState().data!.ownerId
  if (owner && owner !== user.id) { st.setSync('conflict', user.email ?? ''); return false }
  running = true
  st.setSync('syncing', user.email ?? '')
  try {
    const { data: row, error } = await supabase.from('user_data').select('data, updated_at').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    let merged: AppData = useStore.getState().data!
    if (row?.data) merged = mergeData(merged, row.data as AppData)

    // Notifications envoyées par le serveur (push) → historique de l'application
    const { data: logs } = await supabase.from('notification_log').select('key, type, title, body, url, sent_at').eq('user_id', user.id).order('sent_at', { ascending: false }).limit(100)
    if (logs?.length) {
      const keys = new Set(merged.notifications.map((n) => n.key))
      const add: AppNotification[] = logs.filter((l) => !keys.has(l.key)).map((l) => ({ id: uid(), createdAt: l.sent_at, updatedAt: l.sent_at, key: l.key, type: l.type, title: l.title, body: l.body, url: l.url, date: l.sent_at, read: false, pushed: true }))
      if (add.length) merged = { ...merged, notifications: [...merged.notifications, ...add].slice(-300) }
    }
    merged = compact({ ...merged, ownerId: user.id })
    const { error: upErr } = await supabase.from('user_data').upsert({ user_id: user.id, data: merged, updated_at: nowIso(), device: navigator.userAgent.slice(0, 120) })
    if (upErr) throw upErr
    useStore.getState().replaceData(merged, true)
    useStore.getState().setSync('idle', user.email ?? '')
    return true
  } catch (e) {
    console.warn('Synchronisation impossible', e)
    useStore.getState().setSync(navigator.onLine ? 'error' : 'offline')
    return false
  } finally {
    running = false
    if (pendingAgain) { pendingAgain = false; scheduleSync(1500) }
  }
}

export function scheduleSync(delay = 2500) {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), delay)
}

export function startSync() {
  if (!supabase || started) return
  started = true
  onDataChange(() => scheduleSync())
  supabase.auth.onAuthStateChange((evt, session) => {
    if (session?.user) {
      useStore.getState().setSync('idle', session.user.email ?? '')
      if (evt === 'SIGNED_IN' || evt === 'INITIAL_SESSION') scheduleSync(300)
    } else useStore.getState().setSync('local', '')
  })
  window.addEventListener('online', () => scheduleSync(500))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(400) })
}

/** Récupère la copie distante (premier lancement sur un nouvel appareil) */
export async function pullRemote(): Promise<AppData | null> {
  if (!supabase) return null
  const user = await currentUserId()
  if (!user) return null
  const { data } = await supabase.from('user_data').select('data').eq('user_id', user.id).maybeSingle()
  return data?.data ? ({ ...(data.data as AppData), ownerId: user.id }) : null
}

/**
 * Conflit de compte : remplace les données de l'appareil par celles du compte connecté.
 * Les données présentes sont d'abord gardées dans une sauvegarde de l'appareil.
 * Renvoie false si le compte connecté n'a encore aucune donnée (il faut alors repartir de zéro).
 */
export async function adoptConnectedAccount(): Promise<boolean> {
  const { set: idbSet } = await import('idb-keyval')
  const cur = useStore.getState().data
  if (cur) await idbSet('backup:autre-compte', cur).catch(() => {})
  const remote = await pullRemote()
  if (!remote) return false
  useStore.getState().replaceData(remote, true)
  scheduleSync(300)
  return true
}
