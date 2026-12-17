import { get as idbGet, set as idbSet, del as idbDel, keys as idbKeys } from 'idb-keyval'
import type { AppData } from './types'
import { supabase } from './supabase'

/** Compresse une photo de justificatif (max 1400 px, JPEG ~75 %) */
export async function compressImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null)
  if (!bmp) return file
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((res) => c.toBlob((b) => res(b ?? file), 'image/jpeg', 0.75))
}

export async function saveReceipt(id: string, blob: Blob) {
  await idbSet('receipt:' + id, blob)
  if (!supabase) return
  const { data } = await supabase.auth.getSession()
  const uidv = data.session?.user.id
  if (!uidv) return
  const res = await supabase.storage.from('receipts').upload(`${uidv}/${id}.jpg`, blob, { upsert: true, contentType: 'image/jpeg' }).catch(() => ({ error: true }))
  if ((res as any)?.error) markReceiptPending(id)
}

export async function loadReceiptUrl(id: string): Promise<string | null> {
  const local = await idbGet<Blob>('receipt:' + id).catch(() => undefined)
  if (local) return URL.createObjectURL(local)
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  const uidv = data.session?.user.id
  if (!uidv) return null
  const { data: file } = await supabase.storage.from('receipts').download(`${uidv}/${id}.jpg`)
  if (!file) return null
  await idbSet('receipt:' + id, file).catch(() => {})
  return URL.createObjectURL(file)
}

/** Supprime une photo de justificatif, sur l'appareil et dans le cloud */
export async function deleteReceipt(id: string) {
  await idbDel('receipt:' + id).catch(() => {})
  if (!supabase) return
  const { data } = await supabase.auth.getSession()
  const uidv = data.session?.user.id
  if (uidv) await supabase.storage.from('receipts').remove([`${uidv}/${id}.jpg`]).catch(() => {})
}

/** Photos encore utiles : celles d'une opération active, ou supprimée depuis moins de 30 jours (pour « Annuler ») */
function receiptsInUse(data: AppData) {
  const limit = new Date(Date.now() - 30 * 86400000).toISOString()
  return new Set(data.transactions.filter((t) => t.receiptId && (!t.deleted || t.updatedAt > limit)).map((t) => t.receiptId!))
}

// Photos pas encore envoyées dans le cloud (hors connexion) : renvoyées après une synchronisation réussie
const PENDING = 'pecule-receipts-pending'
const readPending = (): string[] => { try { return JSON.parse(localStorage.getItem(PENDING) || '[]') } catch { return [] } }
const writePending = (ids: string[]) => { try { localStorage.setItem(PENDING, JSON.stringify([...new Set(ids)].slice(-500))) } catch { /* */ } }
export function markReceiptPending(id: string) { writePending([...readPending(), id]) }

export async function retryPendingUploads() {
  const ids = readPending()
  if (!ids.length || !supabase) return
  const { data } = await supabase.auth.getSession()
  const uidv = data.session?.user.id
  if (!uidv) return
  const left: string[] = []
  for (const id of ids) {
    const blob = await idbGet<Blob>('receipt:' + id).catch(() => undefined)
    if (!blob) continue
    const { error } = await supabase.storage.from('receipts').upload(`${uidv}/${id}.jpg`, blob, { upsert: true, contentType: 'image/jpeg' })
    if (error) left.push(id)
  }
  writePending(left)
}

/**
 * Nettoyage des photos orphelines (au plus une fois par jour).
 * N'est lancé qu'après une synchronisation réussie (ou en mode local), jamais en démonstration :
 * l'état de l'appareil doit être complet pour juger qu'une photo n'est plus utile.
 * Dans le cloud, une photo n'est supprimée que si elle a plus de 30 jours et n'est plus utilisée.
 */
export async function cleanupReceipts(data: AppData, ctx: { userId: string | null; synced: boolean }) {
  try { if (localStorage.getItem('pecule-demo') === '1') return } catch { return }
  if (ctx.userId && (!ctx.synced || data.ownerId !== ctx.userId)) return
  try {
    const day = new Date().toISOString().slice(0, 10)
    if (localStorage.getItem('pecule-receipts-cleanup') === day) return
    localStorage.setItem('pecule-receipts-cleanup', day)
  } catch { /* */ }
  const used = receiptsInUse(data)
  const pending = new Set(readPending())
  const local = (await idbKeys().catch(() => [])).map(String).filter((k) => k.startsWith('receipt:'))
  // Sur l'appareil, une photo pas encore envoyée n'est jamais supprimée
  for (const k of local) { const id = k.slice(8); if (!used.has(id) && !pending.has(id)) await idbDel(k).catch(() => {}) }
  if (!ctx.userId || !supabase) return
  const old = Date.now() - 30 * 86400000
  for (let offset = 0; offset < 20000; offset += 1000) {
    const { data: files, error } = await supabase.storage.from('receipts').list(ctx.userId, { limit: 1000, offset })
    if (error || !files?.length) break
    const orphans = files
      .filter((f) => f.name.endsWith('.jpg') && !used.has(f.name.slice(0, -4)) && Date.parse((f as any).created_at ?? '') < old)
      .map((f) => `${ctx.userId}/${f.name}`)
    if (orphans.length) await supabase.storage.from('receipts').remove(orphans)
    if (files.length < 1000) break
  }
}

/** Efface toutes les photos de l'appareil (suppression du compte ou de l'appareil) */
export async function wipeLocalReceipts() {
  const local = (await idbKeys().catch(() => [])).map(String).filter((k) => k.startsWith('receipt:'))
  for (const k of local) await idbDel(k).catch(() => {})
}
