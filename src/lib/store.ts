import { create } from 'zustand'
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import type { AppData, AppNotification, CollectionKey, Entity, Recurring, Settings, Transaction } from './types'
import { buildInitialData, type StartOptions } from './defaults'
import { compact, migrate } from './merge'
import { iouSettledBy } from './iouLink'
import { wipeLocalReceipts } from './receipts'
import { autoPostId, dueAutoPosts, transactionFromOccurrence } from './finance'
import type { Alert } from './alerts'
import { nowIso, today, uid } from './utils'

const KEY = 'pecule-data-v1'

export type Toast = { id: string; text: string; tone?: 'success' | 'error' | 'info'; undo?: () => void }
export type SyncState = 'local' | 'idle' | 'syncing' | 'error' | 'offline' | 'conflict'

type ItemOf<K extends CollectionKey> = AppData[K][number]

interface Store {
  data: AppData | null
  loaded: boolean
  locked: boolean
  sync: SyncState
  lastSync?: string
  userEmail?: string
  toasts: Toast[]
  celebrate: { title: string; subtitle?: string } | null
  addSheet: { open: boolean; kind?: Transaction['kind']; edit?: Transaction; preset?: Partial<Transaction> }

  init: () => Promise<void>
  replaceData: (d: AppData, persistOnly?: boolean) => void
  onboard: (seed: StartOptions, patch?: Partial<Settings>) => void
  upsert: <K extends CollectionKey>(key: K, item: Partial<ItemOf<K>> & { id?: string }) => string
  remove: <K extends CollectionKey>(key: K, id: string) => void
  restore: <K extends CollectionKey>(key: K, id: string) => void
  updateSettings: (patch: Partial<Settings>) => void
  addTx: (t: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>) => string
  postOccurrence: (r: Recurring, date: string, amount?: number) => void
  skipOccurrence: (r: Recurring, date: string) => void
  runAutoPost: () => number
  addAlerts: (alerts: Alert[]) => Alert[]
  markNotificationsRead: () => void
  toast: (text: string, tone?: Toast['tone'], undo?: () => void) => void
  dismissToast: (id: string) => void
  setCelebrate: (c: Store['celebrate']) => void
  openAdd: (o?: Partial<Store['addSheet']>) => void
  closeAdd: () => void
  setLocked: (v: boolean) => void
  setSync: (s: SyncState, email?: string) => void
  wipeLocal: () => Promise<void>
}

let persistTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<(d: AppData) => void>()
/** Abonnement aux modifications (utilisé par la synchronisation cloud) */
export function onDataChange(fn: (d: AppData) => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function persist(d: AppData) {
  clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    idbSet(KEY, d)
      // Une copie de secours dans localStorage devient périmée dès que IndexedDB refonctionne : on la retire
      .then(() => { try { localStorage.removeItem(KEY) } catch { /* */ } })
      .catch(() => {
        try { localStorage.setItem(KEY, JSON.stringify(d)) } catch { useStore.getState().toast('Stockage plein : tes dernières modifications ne sont peut-être pas enregistrées', 'error') }
      })
  }, 250)
  try {
    localStorage.setItem('pecule-theme', JSON.stringify({ theme: d.settings.theme, accent: d.settings.accent, style: d.settings.style }))
  } catch { /* navigation privée */ }
}

const stamp = <T extends Partial<Entity>>(item: T, existing?: Entity): T & Entity => {
  const t = nowIso()
  return { ...(existing ?? {}), ...item, id: item.id ?? existing?.id ?? uid(), createdAt: existing?.createdAt ?? item.createdAt ?? t, updatedAt: t } as T & Entity
}

export const useStore = create<Store>((set, get) => {
  const commit = (d: AppData, notify = true) => {
    set({ data: d })
    persist(d)
    if (notify) listeners.forEach((l) => l(d))
  }
  const mutate = (fn: (d: AppData) => AppData) => {
    const cur = get().data
    if (!cur) return
    commit(fn(cur))
  }

  return {
    data: null,
    loaded: false,
    locked: false,
    sync: 'local',
    toasts: [],
    celebrate: null,
    addSheet: { open: false },

    async init() {
      let raw: AppData | undefined
      try { raw = await idbGet(KEY) } catch { /* IndexedDB indisponible */ }
      if (!raw) {
        try { const s = localStorage.getItem(KEY); if (s) raw = JSON.parse(s) } catch { /* */ }
      }
      const data = raw ? migrate(raw) : null
      set({ data, loaded: true, locked: Boolean(data?.settings.pinHash) })
      if (data) get().runAutoPost()
    },

    replaceData(d, persistOnly) {
      commit(compact(migrate(d)), !persistOnly)
    },

    onboard(seed, patch) {
      const d = buildInitialData(seed)
      d.settings = { ...d.settings, ...patch, onboarded: true, updatedAt: nowIso() }
      commit(d)
      get().runAutoPost()
    },

    upsert(key, item) {
      let id = item.id ?? uid()
      mutate((d) => {
        const list = d[key] as Entity[]
        const idx = item.id ? list.findIndex((x) => x.id === item.id) : -1
        const next = [...list]
        const rec = stamp({ ...item, id } as any, idx >= 0 ? list[idx] : undefined)
        if (idx >= 0) next[idx] = rec
        else next.push(rec)
        id = rec.id
        return { ...d, [key]: next }
      })
      return id
    },

    remove(key, id) {
      mutate((d) => {
        const next = { ...d, [key]: (d[key] as Entity[]).map((x) => (x.id === id ? { ...x, deleted: true, updatedAt: nowIso() } : x)) }
        // Supprimer l'encaissement d'un remboursement : la personne doit de nouveau (le lien est gardé pour « Annuler »)
        if (key === 'transactions') {
          const tx = d.transactions.find((t) => t.id === id)
          const iou = tx && iouSettledBy(d, tx)
          if (iou) next.ious = d.ious.map((i) => (i.id === iou.id ? { ...i, settledAt: undefined, settledTxId: id, updatedAt: nowIso() } : i))
        }
        return next
      })
    },

    restore(key, id) {
      mutate((d) => {
        const next = { ...d, [key]: (d[key] as Entity[]).map((x) => (x.id === id ? { ...x, deleted: false, updatedAt: nowIso() } : x)) }
        // Restaurer cet encaissement : la personne redevient « remboursée »
        if (key === 'transactions') next.ious = d.ious.map((i) => (!i.deleted && !i.settledAt && i.settledTxId === id ? { ...i, settledAt: nowIso(), updatedAt: nowIso() } : i))
        return next
      })
    },

    updateSettings(patch) {
      const t = nowIso()
      const fu = Object.fromEntries(Object.keys(patch).map((k) => [k, t]))
      mutate((d) => ({ ...d, settings: { ...d.settings, ...patch, updatedAt: t, fieldUpdatedAt: { ...(d.settings.fieldUpdatedAt ?? {}), ...fu } } }))
    },

    addTx(t) {
      return get().upsert('transactions', t as any)
    },

    postOccurrence(r, date, amount) {
      get().addTx(transactionFromOccurrence(r, date, amount))
    },

    skipOccurrence(r, date) {
      get().upsert('recurrings', { ...r, skipped: [...(r.skipped ?? []), date] })
    },

    runAutoPost() {
      const d = get().data
      if (!d) return 0
      const due = dueAutoPosts(d, today())
      if (!due.length) return 0
      mutate((cur) => ({
        ...cur,
        transactions: [...cur.transactions, ...due.filter((p) => !cur.transactions.some((t) => t.id === autoPostId(p.recurring.id, p.date))).map((p) => stamp({ ...transactionFromOccurrence(p.recurring, p.date), id: autoPostId(p.recurring.id, p.date) } as any) as Transaction)],
      }))
      return due.length
    },

    addAlerts(alerts) {
      const d = get().data
      if (!d) return []
      const keys = new Set(d.notifications.map((n) => n.key))
      const fresh = alerts.filter((a) => !keys.has(a.key))
      if (!fresh.length) return []
      const t = nowIso()
      const items: AppNotification[] = fresh.map((a) => ({ id: uid(), createdAt: t, updatedAt: t, key: a.key, type: a.type, title: a.title, body: a.body, url: a.url, date: t, read: false }))
      mutate((cur) => ({ ...cur, notifications: [...cur.notifications, ...items].slice(-300) }))
      return fresh
    },

    markNotificationsRead() {
      const t = nowIso()
      mutate((d) => ({ ...d, notifications: d.notifications.map((n) => (n.read ? n : { ...n, read: true, updatedAt: t })) }))
    },

    toast(text, tone = 'success', undo) {
      const id = uid()
      set((s) => ({ toasts: [...s.toasts.slice(-1), { id, text, tone, undo }] }))
      setTimeout(() => get().dismissToast(id), undo ? 5000 : 3200)
    },
    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
    },
    setCelebrate(c) { set({ celebrate: c }) },
    openAdd(o) { set({ addSheet: { open: true, kind: 'expense', ...o } }) },
    closeAdd() { set((s) => ({ addSheet: { ...s.addSheet, open: false } })) },
    setLocked(v) { set({ locked: v }) },
    setSync(s, email) { set({ sync: s, ...(email !== undefined ? { userEmail: email } : {}), ...(s === 'idle' ? { lastSync: nowIso() } : {}) }) },
    async wipeLocal() {
      // Plus aucune écriture en attente ne doit recréer les données
      clearTimeout(persistTimer)
      set({ data: null })
      await idbDel(KEY).catch(() => {})
      await wipeLocalReceipts()
      // Sauvegardes, copie de démonstration et caches de cet appareil
      const { keys, del } = await import('idb-keyval')
      for (const k of (await keys().catch(() => [])).map(String)) if (k.startsWith('backup:') || k.startsWith('demo:')) await del(k).catch(() => {})
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith('pecule-') && k !== 'pecule-theme') localStorage.removeItem(k)
      } catch { /* */ }
    },
  }
})

/** Sélecteur pratique : les données sont garanties non nulles dans les écrans principaux */
export const useData = () => useStore((s) => s.data!)
