// Verrouillage de l'application : code avec empreinte salée et lente (PBKDF2),
// délai croissant après plusieurs erreurs, et déverrouillage par Face ID / Touch ID (WebAuthn) si l'appareil le permet.
// Rappel honnête : c'est un écran de protection de l'application ; le chiffrement des fichiers est assuré par le verrouillage de l'iPhone.

import { sha256 } from './utils'

const enc = new TextEncoder()
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer)).map((x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (h: string) => new Uint8Array(h.match(/.{2}/g)!.map((x) => parseInt(x, 16)))

/** Empreinte d'un code : « pbkdf2$<sel>$<empreinte> » (150 000 itérations) */
export async function hashPin(pin: string, saltHex?: string) {
  const salt = saltHex ? unhex(saltHex) : crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, key, 256)
  return `pbkdf2$${hex(salt)}$${hex(bits)}`
}

/** Vérifie un code, y compris l'ancien format (SHA-256 simple) */
export async function verifyPin(pin: string, stored: string) {
  if (stored.startsWith('pbkdf2$')) {
    const [, salt] = stored.split('$')
    return (await hashPin(pin, salt)) === stored
  }
  return (await sha256('pecule:' + pin)) === stored
}

export const isLegacyHash = (stored?: string) => Boolean(stored && !stored.startsWith('pbkdf2$'))

// --- Limite d'essais : 5 erreurs, puis 30 s, 1 min, 2 min… (jusqu'à 15 min)
const LK = 'pecule-lock-attempts'
type Attempts = { fails: number; until: number }
const readA = (): Attempts => { try { return JSON.parse(localStorage.getItem(LK) || '') } catch { return { fails: 0, until: 0 } } }
const writeA = (a: Attempts) => { try { localStorage.setItem(LK, JSON.stringify(a)) } catch { /* */ } }

export function lockDelayLeft(now = Date.now()) { return Math.max(0, readA().until - now) }
export function registerFailure(now = Date.now()) {
  const a = readA()
  const fails = a.fails + 1
  const wait = fails >= 5 ? Math.min(15 * 60000, 30000 * 2 ** (fails - 5)) : 0
  writeA({ fails, until: wait ? now + wait : 0 })
  return { fails, wait }
}
export function resetFailures() { writeA({ fails: 0, until: 0 }) }

// --- Face ID / Touch ID (clé d'accès liée à cet appareil, gardée sur l'appareil)
const BK = 'pecule-biometric-id'
export async function biometricAvailable() {
  try { return Boolean(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) } catch { return false }
}
export const biometricEnabled = () => { try { return Boolean(localStorage.getItem(BK)) } catch { return false } }

export async function enableBiometric(): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'Pécule', id: location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'pecule', displayName: 'Pécule' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null
    if (!cred) return false
    localStorage.setItem(BK, hex(cred.rawId))
    return true
  } catch { return false }
}
export function disableBiometric() { try { localStorage.removeItem(BK) } catch { /* */ } }

export async function unlockWithBiometric(): Promise<boolean> {
  const id = (() => { try { return localStorage.getItem(BK) } catch { return null } })()
  if (!id) return false
  try {
    const got = await navigator.credentials.get({
      publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unhex(id) }], userVerification: 'required', timeout: 60000, rpId: location.hostname },
    })
    return Boolean(got)
  } catch { return false }
}
