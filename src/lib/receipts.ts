import { get as idbGet, set as idbSet } from 'idb-keyval'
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
