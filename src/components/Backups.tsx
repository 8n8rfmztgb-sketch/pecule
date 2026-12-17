import { useEffect, useState } from 'react'
import { get as idbGet } from 'idb-keyval'
import { useStore } from '../lib/store'
import { backupStatus, buildRestored, listBackups, loadBackup, runDailyBackup, type BackupInfo } from '../lib/backups'
import { fmtDate, today } from '../lib/utils'
import { Icon } from './icons'
import { Button, Sheet, useConfirm } from './ui'
import type { AppData } from '../lib/types'

/** Sauvegardes automatiques : liste des 7 derniers jours et restauration */
const undoKey = () => `backup:avant-restauration:${useStore.getState().data?.ownerId ?? 'local'}`
const statusLine = () => {
  const st = backupStatus()
  const age = (d?: string) => !d ? 'jamais' : d === today() ? 'aujourd’hui' : `le ${fmtDate(d, 'day')}`
  return `Dernière copie sur l’appareil : ${age(st.localDay)} · dans le compte : ${age(st.cloudDay)}${st.cloudError ? ' (échec de la dernière tentative)' : ''}`
}

export function BackupsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useStore((s) => s.toast)
  const [items, setItems] = useState<BackupInfo[] | null>(null)
  const [undo, setUndo] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirm, node] = useConfirm()

  useEffect(() => {
    if (!open) return
    setItems(null)
    void listBackups(useStore.getState().data).then(setItems)
    void idbGet(undoKey()).then((v) => setUndo(Boolean(v))).catch(() => setUndo(false))
  }, [open])

  const apply = async (snap: AppData, label: string) => {
    const cur = useStore.getState().data!
    const { set } = await import('idb-keyval')
    await set(undoKey(), cur).catch(() => {})
    try { useStore.getState().replaceData(buildRestored(cur, snap)) } catch (e) { toast(e instanceof Error ? e.message : 'Restauration impossible', 'error'); return }
    toast(`Données revenues ${label}`)
    onClose()
  }

  const restore = async (b: BackupInfo) => {
    const label = b.day === today() ? 'à ce matin' : `au ${fmtDate(b.day, 'day')}`
    if (!(await confirm({ title: `Revenir ${label} ?`, text: 'Tout ce qui a été ajouté ou modifié depuis sera retiré, sur tous tes appareils. Tu pourras annuler ce retour juste après.', confirm: 'Revenir' }))) return
    setBusy(b.day)
    const snap = await loadBackup(b.day, useStore.getState().data)
    setBusy(null)
    if (!snap) return toast('Sauvegarde introuvable', 'error')
    await apply(snap, label)
  }

  const undoRestore = async () => {
    const snap = await idbGet<AppData>(undoKey()).catch(() => undefined)
    if (!snap) return
    if (!(await confirm({ title: 'Annuler le dernier retour en arrière ?', text: 'Tes données redeviennent celles d’avant la restauration.', confirm: 'Annuler le retour' }))) return
    await apply(snap, 'comme avant la restauration')
  }

  return (
    <Sheet open={open} onClose={onClose} title="Sauvegardes automatiques">
      <p className="mb-3 text-[13.5px] leading-relaxed text-muted">Une copie est faite chaque jour où tu ouvres Pécule, et les 7 dernières sont gardées : sur cet appareil, et dans ton compte si tu es connecté.</p>
      <p className="mb-3 text-[12.5px] text-faint">{statusLine()}</p>
      {items === null ? <p className="py-6 text-center text-[14px] text-muted">Chargement…</p>
        : items.length === 0 ? <p className="py-6 text-center text-[14px] text-muted">Aucune sauvegarde pour l’instant. La première sera faite aujourd’hui.</p>
        : (
          <div className="space-y-2">
            {items.map((b) => (
              <div key={b.day} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3 ring-1 ring-line">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--surface-solid)]"><Icon name="History" size={16} /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] font-semibold">{b.day === today() ? 'Aujourd’hui' : fmtDate(b.day, 'day')}</p>
                  <p className="text-[12px] text-muted">{[b.local && 'sur l’appareil', b.cloud && 'dans le compte'].filter(Boolean).join(' · ')}</p>
                </div>
                <Button size="sm" variant="secondary" loading={busy === b.day} onClick={() => restore(b)}>Revenir</Button>
              </div>
            ))}
          </div>
        )}
      <div className="mt-4 space-y-2">
        <Button variant="secondary" className="w-full" icon="Save" onClick={async () => { await runDailyBackup(useStore.getState().data!, true); setItems(await listBackups(useStore.getState().data)); toast('Sauvegarde faite') }}>Sauvegarder maintenant</Button>
        {undo && <Button variant="ghost" className="w-full" icon="Undo2" onClick={undoRestore}>Annuler le dernier retour en arrière</Button>}
      </div>
      {node}
    </Sheet>
  )
}
