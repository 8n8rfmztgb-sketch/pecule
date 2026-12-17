// Suivi des remboursements : qui te doit quoi, et ce que tu dois.
import { SpaceLinks } from '../components/SpaceLinks'
import { useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Iou } from '../lib/types'
import { alive } from '../lib/finance'
import { iouSummary } from '../lib/extras'
import { settleIou, unsettleIou } from '../lib/shared'
import { fmt, fmtDate, parseAmount, relDay, today } from '../lib/utils'
import { Badge, Button, Card, Empty, Field, IconButton, Money, Page, SectionTitle, Segmented, Sheet, Toggle, cx, useConfirm } from '../components/ui'
import { Icon } from '../components/icons'
import { IOU_KINDS, iouKind, shareReminder } from '../lib/remind'

export default function Ious() {
  const data = useData()
  const [edit, setEdit] = useState<Partial<Iou> | null>(null)
  const s = iouSummary(data)
  const done = alive(data.ious).filter((i) => i.settledAt).sort((a, b) => (b.settledAt ?? '').localeCompare(a.settledAt ?? ''))
  const t = today()
  const toast = useStore((st) => st.toast)
  const [confirm, confirmNode] = useConfirm()
  const reopen = async (i: Iou) => {
    const ok = await confirm({ title: 'Remettre en cours ?', text: i.direction === 'owed_to_me' ? `${i.person} te devra de nouveau ${fmt(i.amount)}, et ce remboursement sera retiré de ton solde.` : `Tu devras de nouveau ${fmt(i.amount)} à ${i.person}.`, confirm: 'Remettre en cours' })
    if (!ok) return
    unsettleIou(i.id)
    toast('Remis en cours')
  }
  return (
    <Page title="Remboursements" back right={<IconButton name="Plus" label="Ajouter" onClick={() => setEdit({ direction: 'owed_to_me', date: t })} />}>
      <SpaceLinks space="depenses" />
      <div className="grid grid-cols-2 gap-3">
        <Card className="!p-3.5"><p className="text-[12px] text-muted">On te doit</p><Money value={s.owed} className="text-[22px] font-bold text-good" /></Card>
        <Card className="!p-3.5"><p className="text-[12px] text-muted">Tu dois</p><Money value={s.owe} className="text-[22px] font-bold" /></Card>
      </div>
      <SectionTitle>En cours</SectionTitle>
      {s.open.length === 0 ? <Empty icon="HandCoins" title="Aucun remboursement en cours" text="Tu as avancé de l’argent à quelqu’un ou on t’a dépanné ? Note-le ici, je te le rappellerai." action="Ajouter" onAction={() => setEdit({ direction: 'owed_to_me', date: t })} /> : (
        <div className="space-y-2.5">
          {s.open.sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')).map((i) => {
            const late = i.dueDate && i.dueDate < t
            return (
              <Card key={i.id} onClick={() => setEdit(i)} className="!p-3.5">
                <div className="flex items-center gap-3">
                  <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-full text-[15px] font-bold', i.direction === 'owed_to_me' ? 'bg-good/15 text-good' : 'bg-warn/15 text-warn')}>{(i.kind ?? 'personne') === 'personne' ? i.person.slice(0, 1).toUpperCase() : <Icon name={iouKind(i).icon} size={17} />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{i.direction === 'owed_to_me' ? `${i.person} te doit` : `Tu dois à ${i.person}`}</p>
                    <p className="truncate text-[12.5px] text-muted">{i.note || 'Sans motif'} · {fmtDate(i.date, 'day')}{i.dueDate ? ` · échéance ${relDay(i.dueDate, t).toLowerCase()}` : ''}</p>
                  </div>
                  <div className="text-right"><Money value={i.amount} className="block text-[16px] font-bold" />{late && <Badge tone="bad">En retard</Badge>}</div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      {done.length > 0 && (
        <>
          <SectionTitle>Réglés</SectionTitle>
          <Card className="!py-1">{done.slice(0, 20).map((i) => (
            <button key={i.id} type="button" onClick={() => reopen(i)} className="press flex w-full items-center justify-between gap-2 border-b border-line py-2.5 text-left text-[14px] last:border-0">
              <span className="text-muted">{i.direction === 'owed_to_me' ? `${i.person} t’a remboursé` : `Remboursé à ${i.person}`}</span>
              <span className="flex items-center gap-2"><Money value={i.amount} /><span className="text-[12px] text-faint">↺</span></span>
            </button>
          ))}</Card>
          <p className="mt-1.5 px-1 text-[11.5px] text-faint">Marqué réglé par erreur ? Touche la ligne pour le remettre en cours.</p>
        </>
      )}
      <IouSheet value={edit} onClose={() => setEdit(null)} />
      {confirmNode}
    </Page>
  )
}

function IouSheet({ value, onClose }: { value: Partial<Iou> | null; onClose: () => void }) {
  const data = useData()
  const { upsert, remove, addTx, toast } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [f, setF] = useState<Partial<Iou>>({})
  const [amount, setAmount] = useState('')
  const [record, setRecord] = useState(true)
  const [k, setK] = useState('')
  const key = value ? value.id ?? 'new' : ''
  if (key !== k) { setK(key); if (value) { setF(value); setAmount(value.amount ? String(value.amount).replace('.', ',') : '') } }
  const amt = parseAmount(amount)
  const valid = f.person?.trim() && Number.isFinite(amt) && amt > 0
  const account = alive(data.accounts).find((a) => a.type === 'courant') ?? alive(data.accounts)[0]

  const save = () => { if (!valid) return; upsert('ious', { ...f, person: f.person!.trim(), amount: amt } as any); toast(f.id ? 'Modifié' : 'Ajouté, je te le rappellerai'); onClose() }
  const settle = () => {
    if (!f.id || !valid) return
    const id = f.id
    settleIou(data, { ...(f as Iou), amount: amt }, record && Boolean(account))
    toast('Marqué comme réglé 🎉', 'success', () => unsettleIou(id)); onClose()
  }
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={f.id ? 'Remboursement' : 'Nouveau remboursement'} full footer={
      <div className="flex gap-2">
        {f.id && <Button variant="danger" icon="Trash2" className="w-14 !px-0" onClick={async () => { if (await confirm({ title: 'Supprimer ?', confirm: 'Supprimer', danger: true })) { remove('ious', f.id!); onClose() } }}><span className="sr-only">Supprimer</span></Button>}
        <Button className="flex-1" variant={f.id ? 'secondary' : 'primary'} onClick={save} disabled={!valid}>Enregistrer</Button>
        {f.id && <Button className="flex-1" icon="Check" onClick={settle} disabled={!valid}>Réglé</Button>}
      </div>}>
      {node}
      <div className="space-y-4 py-2">
        <Segmented value={f.direction ?? 'owed_to_me'} onChange={(v) => setF({ ...f, direction: v })} options={[{ value: 'owed_to_me', label: 'On me doit' }, { value: 'i_owe', label: 'Je dois' }]} />
        {(f.direction ?? 'owed_to_me') === 'owed_to_me' && !f.txId && (
          <Field label="C’est quoi ?">
            <select className="field" value={f.kind ?? 'personne'} onChange={(e) => setF({ ...f, kind: e.target.value as Iou['kind'] })}>
              {IOU_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </Field>
        )}
        <Field label={iouKind(f).who}><input className="field" value={f.person ?? ''} maxLength={40} placeholder={iouKind(f).who} onChange={(e) => setF({ ...f, person: e.target.value })} /></Field>
        <Field label="Montant"><div className="relative"><input className="field num pr-9" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span></div></Field>
        <Field label="Motif (facultatif)"><input className="field" value={f.note ?? ''} maxLength={80} placeholder="Ex. place de concert" onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" className="field" value={f.date ?? today()} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="À rendre avant le"><input type="date" className="field" value={f.dueDate ?? ''} onChange={(e) => setF({ ...f, dueDate: e.target.value || undefined })} /></Field>
        </div>
        {f.id && (f.direction ?? 'owed_to_me') === 'owed_to_me' && (
          <Button variant="secondary" className="w-full" icon="Share2" onClick={async () => { const r = await shareReminder({ ...(f as Iou), amount: amt }); if (r === 'copied') toast('Message de relance copié') }}>Relancer</Button>
        )}
        {f.id && <Toggle checked={record} onChange={setRecord} label="Enregistrer l’opération au règlement" desc={f.direction === 'owed_to_me' ? (f.txId ? 'Diminue la dépense partagée d’origine (pas un revenu)' : 'Ajoute un revenu « Remboursement » sur ton compte courant') : 'Ajoute une dépense sur ton compte courant'} />}
        <p className="flex gap-2 text-[12px] text-faint"><Icon name="Bell" size={14} className="mt-0.5 shrink-0" />Je te préviens 3 jours avant l’échéance, puis si elle est dépassée.</p>
      </div>
    </Sheet>
  )
}

export { fmt }
