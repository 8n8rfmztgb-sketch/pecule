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
  await supabase.storage.from('receipts').upload(`${uidv}/${id}.jpg`, blob, { upsert: true, contentType: 'image/jpeg' }).catch(() => {})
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

/** Nettoyage des photos orphelines (au plus une fois par jour) */
export async function cleanupReceipts(data: AppData) {
  try {
    const day = new Date().toISOString().slice(0, 10)
    if (localStorage.getItem('pecule-receipts-cleanup') === day) return
    localStorage.setItem('pecule-receipts-cleanup', day)
  } catch { /* */ }
  const used = receiptsInUse(data)
  const local = (await idbKeys().catch(() => [])).map(String).filter((k) => k.startsWith('receipt:'))
  for (const k of local) if (!used.has(k.slice(8))) await idbDel(k).catch(() => {})
  if (!supabase) return
  const { data: sess } = await supabase.auth.getSession()
  const uidv = sess.session?.user.id
  if (!uidv) return
  const { data: files } = await supabase.storage.from('receipts').list(uidv, { limit: 1000 })
  const orphans = (files ?? []).map((f) => f.name).filter((n) => n.endsWith('.jpg') && !used.has(n.slice(0, -4))).map((n) => `${uidv}/${n}`)
  if (orphans.length) await supabase.storage.from('receipts').remove(orphans).catch(() => {})
}

/** Efface toutes les photos de l'appareil (suppression du compte ou de l'appareil) */
export async function wipeLocalReceipts() {
  const local = (await idbKeys().catch(() => [])).map(String).filter((k) => k.startsWith('receipt:'))
  for (const k of local) await idbDel(k).catch(() => {})
}
