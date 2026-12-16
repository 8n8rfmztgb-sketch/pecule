// Mode démonstration : montrer Pécule avec des données d'exemple sans jamais toucher aux vraies.
// Les vraies données sont mises de côté sur l'appareil, la synchronisation et les sauvegardes sont suspendues.
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import { buildExampleData } from './defaults'
import { useStore } from './store'
import type { AppData } from './types'

const FLAG = 'pecule-demo'
const KEY = 'backup:avant-demo'
export const isDemo = () => { try { return localStorage.getItem(FLAG) === '1' } catch { return false } }

export async function enterDemo() {
  const cur = useStore.getState().data
  if (!cur || isDemo()) return
  await idbSet(KEY, cur)
  localStorage.setItem(FLAG, '1')
  const demo = buildExampleData()
  useStore.getState().replaceData({ ...demo, settings: { ...demo.settings, onboarded: true, theme: cur.settings.theme, style: cur.settings.style } }, true)
}

export async function exitDemo() {
  const real = await idbGet<AppData>(KEY).catch(() => undefined)
  localStorage.removeItem(FLAG)
  if (real) useStore.getState().replaceData(real, true)
  await idbDel(KEY).catch(() => {})
}
