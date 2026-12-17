// Mode démonstration : montrer Pécule avec des données d'exemple sans jamais toucher aux vraies.
// Les vraies données sont mises de côté sur l'appareil (par compte). Pendant la démo : aucune synchronisation,
// sauvegarde, nettoyage de photos ni alerte système. Sans copie des vraies données, on ne quitte pas en silence.
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import { buildExampleData } from './defaults'
import { useStore } from './store'
import { cancelSync, scheduleSync } from './sync'
import type { AppData } from './types'

const FLAG = 'pecule-demo'
const KEY = 'demo:vraies-donnees'
export const isDemo = () => { try { return localStorage.getItem(FLAG) === '1' } catch { return false } }

export async function enterDemo() {
  const cur = useStore.getState().data
  if (!cur || isDemo()) return
  cancelSync() // une synchronisation en cours n'écrira plus rien
  await idbSet(KEY, cur)
  const check = await idbGet<AppData>(KEY).catch(() => undefined)
  if (!check) throw new Error('Impossible de mettre tes données de côté : démonstration annulée')
  localStorage.setItem(FLAG, '1')
  const demo = buildExampleData()
  // La démo garde le propriétaire : elle ne peut jamais être prise pour les données d'un autre compte
  useStore.getState().replaceData({ ...demo, ownerId: cur.ownerId, settings: { ...demo.settings, onboarded: true, theme: cur.settings.theme, style: cur.settings.style } }, true)
}

/** Retour aux vraies données. Renvoie false si la copie est introuvable (la démo reste alors active). */
export async function exitDemo(): Promise<boolean> {
  const real = await idbGet<AppData>(KEY).catch(() => undefined)
  if (!real) return false
  useStore.getState().replaceData(real, true)
  localStorage.removeItem(FLAG)
  await idbDel(KEY).catch(() => {})
  scheduleSync(800)
  return true
}

/** Sortie forcée quand la copie a disparu : les données d'exemple sont effacées, rien n'est envoyé au compte. */
export async function abandonDemo() {
  cancelSync()
  localStorage.removeItem(FLAG)
  await useStore.getState().wipeLocal()
}
