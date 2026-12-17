// Sauvegarde protégée par mot de passe : AES-GCM 256 bits, clé dérivée par PBKDF2 (250 000 itérations).
// Sans le mot de passe, le fichier est illisible. Pécule ne garde pas ce mot de passe : s'il est perdu, le fichier aussi.
const enc = new TextEncoder()
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function keyFrom(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export async function encryptExport(json: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await keyFrom(password, salt)
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(json)))
  // Encodage par morceaux pour les gros fichiers
  let bin = ''
  for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode(...data.subarray(i, i + 0x8000))
  return JSON.stringify({ app: 'Pécule', chiffre: 'AES-GCM', v: 1, salt: b64(salt), iv: b64(iv), data: btoa(bin) })
}

export const isEncryptedExport = (obj: any) => obj && obj.app === 'Pécule' && obj.chiffre === 'AES-GCM' && typeof obj.data === 'string'

export async function decryptExport(obj: any, password: string): Promise<any> {
  const key = await keyFrom(password, unb64(obj.salt))
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.data))
    return JSON.parse(new TextDecoder().decode(plain))
  } catch { throw new Error('Mot de passe incorrect') }
}
