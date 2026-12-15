import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import type { Category, QuickAdd } from '../lib/types'
import { alive } from '../lib/finance'
import { fmt, parseAmount, uid } from '../lib/utils'
import { Icon, PICKABLE_ICONS } from '../components/icons'
import { Badge, Button, Card, CatIcon, Field, IconButton, Page, Segmented, Sheet, Toggle, cx, useConfirm } from '../components/ui'

const COLORS = ['#f97362', '#34d399', '#60a5fa', '#38bdf8', '#a78bfa', '#818cf8', '#2dd4bf', '#f472b6', '#fb923c', '#f87171', '#22d3ee', '#94a3b8', '#fbbf24', '#9ca3af']

export default function Categories() {
  const data = useData()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<'expense' | 'income' | 'rapides'>(params.get('tab') === 'rapides' ? 'rapides' : 'expense')
  const [edit, setEdit] = useState<Partial<Category> | null>(null)
  const cats = alive(data.categories).filter((c) => c.kind === tab)
  return (
    <Page title="Catégories" back right={tab !== 'rapides' ? <IconButton name="Plus" label="Nouvelle catégorie" onClick={() => setEdit({ kind: tab as any, icon: 'Sparkles', color: COLORS[0], subcategories: [] })} /> : undefined}>
      <Segmented className="mb-3" value={tab} onChange={setTab} options={[{ value: 'expense', label: 'Dépenses' }, { value: 'income', label: 'Revenus' }, { value: 'rapides', label: 'Ajouts rapides' }]} />
      {tab === 'rapides' ? <QuickAdds /> : (
        <Card className="!py-1">
          {cats.map((c, i) => (
            <div key={c.id} onClick={() => setEdit(c)} className={cx('press flex cursor-pointer items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
              <CatIcon icon={c.icon} color={c.color} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[15px] font-medium">{c.name}{c.essential && <Badge>essentielle</Badge>}</p>
                <p className="truncate text-[12.5px] text-muted">{c.subcategories.join(' · ') || 'Aucune sous-catégorie'}</p>
              </div>
              <Icon name="ChevronRight" size={17} className="text-faint" />
            </div>
          ))}
        </Card>
      )}
      <CategorySheet value={edit} onClose={() => setEdit(null)} />
    </Page>
  )
}

function CategorySheet({ value, onClose }: { value: Partial<Category> | null; onClose: () => void }) {
  const data = useData()
  const { upsert, remove, toast } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [f, setF] = useState<Partial<Category>>({})
  const [sub, setSub] = useState('')
  const [k, setK] = useState('')
  const key = value ? value.id ?? 'new' : ''
  if (key !== k) { setK(key); if (value) setF(value) }
  const used = f.id ? data.transactions.some((t) => !t.deleted && t.categoryId === f.id) : false
  const dup = alive(data.categories).some((c) => c.id !== f.id && c.kind === f.kind && c.name.toLowerCase() === f.name?.trim().toLowerCase())
  const valid = f.name?.trim() && !dup
  const addSub = () => { const s = sub.trim(); if (s && !f.subcategories?.includes(s)) setF({ ...f, subcategories: [...(f.subcategories ?? []), s] }); setSub('') }
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={f.id ? 'Modifier la catégorie' : 'Nouvelle catégorie'} full footer={
      <div className="flex gap-2">
        {f.id && !f.system && <Button variant="danger" icon="Trash2" className="w-14 !px-0" onClick={async () => {
          if (await confirm({ title: 'Supprimer cette catégorie ?', text: used ? 'Les opérations existantes resteront visibles mais sans catégorie.' : undefined, confirm: 'Supprimer', danger: true })) { remove('categories', f.id!); onClose() }
        }}><span className="sr-only">Supprimer</span></Button>}
        <Button className="flex-1" disabled={!valid} onClick={() => { upsert('categories', { ...f, name: f.name!.trim() } as any); toast('Catégorie enregistrée'); onClose() }}>Enregistrer</Button>
      </div>}>
      {node}
      <div className="space-y-4 py-2">
        <div className="flex justify-center"><CatIcon icon={f.icon} color={f.color} size={64} /></div>
        <Field label="Nom" error={dup ? 'Ce nom existe déjà' : undefined}><input className="field" value={f.name ?? ''} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Icône">
          <div className="grid grid-cols-8 gap-1.5">{PICKABLE_ICONS.map((ic) => <button key={ic} aria-label={ic} onClick={() => setF({ ...f, icon: ic })} className={cx('grid aspect-square place-items-center rounded-xl', f.icon === ic ? 'bg-accent text-white' : 'bg-surface-2')}><Icon name={ic} size={17} /></button>)}</div>
        </Field>
        <Field label="Couleur">
          <div className="flex flex-wrap gap-2">{COLORS.map((c) => <button key={c} aria-label={c} onClick={() => setF({ ...f, color: c })} className={cx('h-8 w-8 rounded-full ring-offset-2 ring-offset-[var(--surface-solid)]', f.color === c && 'ring-2 ring-ink')} style={{ background: c }} />)}</div>
        </Field>
        <Field label="Sous-catégories">
          <div className="mb-2 flex flex-wrap gap-2">
            {(f.subcategories ?? []).map((s) => <span key={s} className="flex items-center gap-1 rounded-full bg-surface-2 py-1 pl-3 pr-1.5 text-[13px]">{s}<button aria-label={`Retirer ${s}`} onClick={() => setF({ ...f, subcategories: f.subcategories!.filter((x) => x !== s) })} className="grid h-5 w-5 place-items-center rounded-full hover:bg-line"><Icon name="X" size={12} /></button></span>)}
          </div>
          <div className="flex gap-2"><input className="field" placeholder="Ajouter…" value={sub} onChange={(e) => setSub(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addSub()} /><Button variant="secondary" onClick={addSub} className="!px-4"><Icon name="Plus" size={18} /></Button></div>
        </Field>
        {f.kind === 'expense' && <Toggle checked={Boolean(f.essential)} onChange={(v) => setF({ ...f, essential: v })} label="Dépense essentielle" desc="Le coach ne la considère pas comme évitable" />}
      </div>
    </Sheet>
  )
}

function QuickAdds() {
  const data = useData()
  const update = useStore((s) => s.updateSettings)
  const list = data.settings.quickAdds
  const cats = alive(data.categories).filter((c) => c.kind === 'expense')
  const [f, setF] = useState<Partial<QuickAdd> & { amountStr?: string }>({ categoryId: cats[0]?.id })
  const add = () => {
    const amount = parseAmount(f.amountStr ?? '')
    if (!f.label?.trim() || !Number.isFinite(amount) || amount <= 0 || !f.categoryId) return
    update({ quickAdds: [...list, { id: uid(), label: f.label.trim(), amount, categoryId: f.categoryId, subcategory: f.subcategory }] })
    setF({ categoryId: f.categoryId })
  }
  const cat = cats.find((c) => c.id === f.categoryId)
  return (
    <div className="space-y-3">
      <p className="px-1 text-[13px] text-muted">Tes dépenses fréquentes, ajoutées en un geste depuis l’écran d’ajout.</p>
      <Card className="!py-1">
        {list.length === 0 && <p className="py-3 text-[14px] text-muted">Aucun raccourci.</p>}
        {list.map((q, i) => {
          const c = data.categories.find((x) => x.id === q.categoryId)
          return (
            <div key={q.id} className={cx('flex items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
              <CatIcon icon={c?.icon} color={c?.color} size={34} />
              <span className="flex-1 text-[14.5px] font-medium">{q.label}<span className="ml-2 text-[12px] text-muted">{q.subcategory ?? c?.name}</span></span>
              <span className="num text-[14px] font-semibold">{fmt(q.amount)}</span>
              <button aria-label="Supprimer" onClick={() => update({ quickAdds: list.filter((x) => x.id !== q.id) })} className="text-faint"><Icon name="X" size={17} /></button>
            </div>
          )
        })}
      </Card>
      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Libellé"><input className="field" value={f.label ?? ''} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Café" /></Field>
          <Field label="Montant"><input className="field num" inputMode="decimal" value={f.amountStr ?? ''} onChange={(e) => setF({ ...f, amountStr: e.target.value })} placeholder="15" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Catégorie"><select className="field" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value, subcategory: undefined })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Sous-catégorie"><select className="field" value={f.subcategory ?? ''} onChange={(e) => setF({ ...f, subcategory: e.target.value || undefined })}><option value="">—</option>{cat?.subcategories.map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
        </div>
        <Button className="w-full" icon="Plus" variant="secondary" onClick={add}>Ajouter le raccourci</Button>
      </Card>
    </div>
  )
}
