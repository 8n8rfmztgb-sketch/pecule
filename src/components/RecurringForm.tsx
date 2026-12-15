import { useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Recurring } from '../lib/types'
import { alive, monthlyEquivalent } from '../lib/finance'
import { FREQUENCIES, PAYMENT_METHODS } from '../lib/defaults'
import { fmt, parseAmount, today } from '../lib/utils'
import { Button, Field, Segmented, Sheet, Toggle, useConfirm } from './ui'

export function RecurringForm({ value, onClose, kind }: { value: Partial<Recurring> | null; onClose: () => void; kind: 'income' | 'expense' }) {
  const data = useData()
  const { upsert, remove, toast } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [f, setF] = useState<Partial<Recurring>>({})
  const [amount, setAmount] = useState('')
  const [k, setK] = useState('')
  const key = value ? value.id ?? 'new' : ''
  const accounts = alive(data.accounts).filter((a) => !a.archived && a.type !== 'credit')
  const debts = alive(data.accounts).filter((a) => a.type === 'credit')
  if (key !== k) {
    setK(key)
    if (value) {
      setF({ kind, frequency: 'monthly', startDate: today(), accountId: accounts[0]?.id, autoPost: kind === 'expense', active: true, paymentMethod: kind === 'income' ? 'virement' : 'prelevement', remindDaysBefore: 2, ...value })
      setAmount(value.amount ? String(value.amount).replace('.', ',') : '')
    }
  }
  const cats = alive(data.categories).filter((c) => c.kind === kind)
  const cat = cats.find((c) => c.id === f.categoryId)
  const amt = parseAmount(amount)
  const valid = f.name?.trim() && Number.isFinite(amt) && amt > 0 && f.categoryId && f.startDate && f.accountId && (!f.endDate || f.endDate >= f.startDate)
  const isIncome = kind === 'income'

  const save = () => {
    if (!valid) return
    const incType = isIncome ? (f.categoryId?.startsWith('inc-') ? (f.categoryId.slice(4) as any) : 'autre') : undefined
    upsert('recurrings', { ...f, kind, name: f.name!.trim(), amount: amt, incomeType: incType } as any)
    toast(f.id ? 'Modifications enregistrées' : isIncome ? 'Revenu récurrent ajouté' : 'Échéance ajoutée')
    onClose()
  }

  return (
    <Sheet open={Boolean(value)} onClose={onClose} full title={f.id ? 'Modifier' : isIncome ? 'Nouveau revenu' : f.isSubscription ? 'Nouvel abonnement' : 'Nouvelle échéance'}
      footer={<div className="flex gap-2">
        {f.id && <Button variant="danger" icon="Trash2" className="w-14 !px-0" onClick={async () => { if (await confirm({ title: 'Supprimer ?', text: 'Les opérations déjà enregistrées sont conservées.', confirm: 'Supprimer', danger: true })) { remove('recurrings', f.id!); onClose(); toast('Supprimé') } }}><span className="sr-only">Supprimer</span></Button>}
        <Button className="flex-1" onClick={save} disabled={!valid}>Enregistrer</Button>
      </div>}>
      {node}
      <div className="space-y-4 py-2">
        <Field label="Nom"><input className="field" value={f.name ?? ''} maxLength={60} placeholder={isIncome ? 'Ex. Salaire, ARE…' : 'Ex. Netflix, assurance…'} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Montant" hint={Number.isFinite(amt) && f.frequency !== 'monthly' ? `≈ ${fmt(monthlyEquivalent({ amount: amt, frequency: f.frequency as any }))} / mois` : undefined}>
            <div className="relative"><input className="field num pr-9" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span></div>
          </Field>
          <Field label="Fréquence">
            <select className="field" value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value as any })}>
              {Object.entries(FREQUENCIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Catégorie">
          <select className="field" value={f.categoryId ?? ''} onChange={(e) => setF({ ...f, categoryId: e.target.value, subcategory: undefined })}>
            <option value="">Choisir…</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {cat && cat.subcategories.length > 0 && (
          <Field label="Sous-catégorie">
            <select className="field" value={f.subcategory ?? ''} onChange={(e) => setF({ ...f, subcategory: e.target.value || undefined })}>
              <option value="">—</option>
              {cat.subcategories.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={isIncome ? 'Date de versement' : 'Prochaine échéance'}><input type="date" className="field" value={f.startDate ?? ''} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field label="Date de fin (facultatif)"><input type="date" className="field" value={f.endDate ?? ''} onChange={(e) => setF({ ...f, endDate: e.target.value || undefined })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Compte">
            <select className="field" value={f.accountId ?? ''} onChange={(e) => setF({ ...f, accountId: e.target.value })}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="Moyen de paiement">
            <select className="field" value={f.paymentMethod} onChange={(e) => setF({ ...f, paymentMethod: e.target.value as any })}>
              {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        {!isIncome && debts.length > 0 && (
          <Field label="Rembourse une dette (facultatif)" hint="Le capital restant dû du crédit diminuera à chaque échéance.">
            <select className="field" value={f.debtAccountId ?? ''} onChange={(e) => setF({ ...f, debtAccountId: e.target.value || undefined })}>
              <option value="">Non</option>
              {debts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        )}
        {!isIncome && (
          <>
            <Toggle checked={Boolean(f.isSubscription)} onChange={(v) => setF({ ...f, isSubscription: v })} label="C’est un abonnement" desc="Suivi dans le gestionnaire d’abonnements" />
            {f.isSubscription && (
              <Field label="Fréquence d’utilisation">
                <Segmented value={(f.usage ?? 'souvent') as any} onChange={(v) => setF({ ...f, usage: v as any })} options={[{ value: 'souvent', label: 'Souvent' }, { value: 'parfois', label: 'Parfois' }, { value: 'rarement', label: 'Rarement' }]} />
              </Field>
            )}
            <Field label={`Rappel ${f.remindDaysBefore ?? 2} jour(s) avant`}>
              <input type="range" className="range" min={0} max={14} value={f.remindDaysBefore ?? 2} style={{ ['--fill' as any]: `${((f.remindDaysBefore ?? 2) / 14) * 100}%` }} onChange={(e) => setF({ ...f, remindDaysBefore: Number(e.target.value) })} />
            </Field>
          </>
        )}
        <Toggle checked={Boolean(f.autoPost)} onChange={(v) => setF({ ...f, autoPost: v })} label="Enregistrer automatiquement" desc={isIncome ? 'Sinon, je te demande de confirmer la réception (revenu réel vs prévu).' : 'L’opération est ajoutée le jour de l’échéance.'} />
        <Toggle checked={f.active !== false} onChange={(v) => setF({ ...f, active: v })} label="Actif" />
      </div>
    </Sheet>
  )
}
