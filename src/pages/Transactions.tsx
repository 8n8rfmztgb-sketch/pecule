import { SpaceLinks } from '../components/SpaceLinks'
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import type { Transaction } from '../lib/types'
import { alive, expensesOf, incomeOf, spendValue } from '../lib/finance'
import { exportTransactionsCsv } from '../lib/csv'
import { addDays, capitalize, fmt, fmtDate, monthKey, monthName, normalize, parseAmount, relDay, shiftMonth, sum, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Card, Empty, IconButton, Money, Page, Pill, Sheet, Field, Button, cx, haptic, useConfirm } from '../components/ui'
import { TxIcon, useOpenEdit, useTxLabel } from '../components/AddTransaction'
import { isCompulsiveCandidate, timeCost } from '../lib/extras'

type Period = 'month' | 'prev' | '3m' | 'year' | 'all'
const PERIODS: Array<{ v: Period; l: string }> = [{ v: 'month', l: 'Ce mois' }, { v: 'prev', l: 'Mois dernier' }, { v: '3m', l: '3 mois' }, { v: 'year', l: 'Cette année' }, { v: 'all', l: 'Tout' }]

export default function Transactions() {
  const data = useData()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'all' | Transaction['kind']>('all')
  const [period, setPeriod] = useState<Period>('month')
  const [cat, setCat] = useState<string>('')
  const [acc, setAcc] = useState<string>('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const label = useTxLabel()
  const openEdit = useOpenEdit()
  const { remove, restore, toast } = useStore.getState()
  const t = today()

  const range = useMemo(() => {
    const mk = monthKey(t)
    if (period === 'month') return [mk + '-01', '9999']
    if (period === 'prev') { const p = shiftMonth(mk, -1); return [p + '-01', p + '-31'] }
    if (period === '3m') return [shiftMonth(mk, -2) + '-01', '9999']
    if (period === 'year') return [t.slice(0, 4) + '-01-01', '9999']
    return ['0000', '9999']
  }, [period, t])

  const list = useMemo(() => {
    const cats = new Map(data.categories.map((c) => [c.id, c.name]))
    const nq = normalize(q)
    // Recherche intelligente : texte, catégorie, montant exact (« 12,50 »), comparaison (« >50 », « <10 »)
    const cmp = nq.match(/^([<>])\s*(\d+(?:[.,]\d+)?)$/)
    const amt = !cmp && /^\d+([.,]\d+)?$/.test(nq) ? parseAmount(nq) : NaN
    return alive(data.transactions)
      .filter((x) => x.date >= range[0] && x.date <= range[1])
      .filter((x) => kind === 'all' || x.kind === kind)
      .filter((x) => !cat || x.categoryId === cat)
      .filter((x) => !acc || x.accountId === acc || x.toAccountId === acc)
      .filter((x) => {
        if (!nq) return true
        if (cmp) { const v = parseAmount(cmp[2]); return cmp[1] === '>' ? x.amount > v : x.amount < v }
        if (Number.isFinite(amt)) return Math.abs(x.amount - amt) < 0.005 || String(x.amount).startsWith(nq.replace(',', '.'))
        const hay = normalize([x.description, cats.get(x.categoryId ?? ''), x.subcategory, x.note, fmtDate(x.date, 'long')].join(' '))
        return nq.split(' ').every((w) => hay.includes(w))
      })
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
  }, [data, q, kind, cat, acc, range])

  const groups = useMemo(() => {
    const m = new Map<string, Transaction[]>()
    for (const x of list) m.set(x.date, [...(m.get(x.date) ?? []), x])
    return [...m.entries()]
  }, [list])

  const totals = { inc: incomeOf(list), exp: expensesOf(list) }
  const activeFilters = [cat, acc].filter(Boolean).length + (kind !== 'all' ? 1 : 0)

  const exportCsv = () => {
    const blob = new Blob([exportTransactionsCsv(data)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `pecule-operations-${t}.csv`
    a.click()
    toast('Export CSV téléchargé')
  }

  const [confirm, confirmNode] = useConfirm()
  const del = async (x: Transaction) => {
    const rec = x.recurringId && x.occurrence ? data.recurrings.find((r) => r.id === x.recurringId && !r.deleted) : undefined
    let skipped = false
    if (rec && !rec.skipped?.includes(x.occurrence!)) {
      skipped = await confirm({ title: 'Et l’échéance prévue ?', text: `Cette opération vient de « ${rec.name} ». Si ce paiement n’a pas eu lieu, ignore l’échéance : elle ne sera plus attendue. Sinon, elle restera prévue dans tes échéances.`, confirm: 'Ignorer l’échéance', cancel: 'La garder prévue' })
      if (skipped) useStore.getState().skipOccurrence(rec, x.occurrence!)
    }
    remove('transactions', x.id)
    haptic(12)
    toast('Opération supprimée', 'success', () => {
      restore('transactions', x.id)
      const r2 = skipped && useStore.getState().data!.recurrings.find((r) => r.id === rec!.id)
      if (r2) useStore.getState().upsert('recurrings', { ...r2, skipped: (r2.skipped ?? []).filter((d) => d !== x.occurrence) })
    })
  }

  return (
    <Page title="Dépenses" right={<div className="flex gap-2"><IconButton name="FileUp" label="Importer un relevé CSV" onClick={() => nav('/import')} /><IconButton name="Download" label="Exporter en CSV" onClick={exportCsv} /></div>}>
      <SpaceLinks space="depenses" />
      {confirmNode}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Icon name="Search" size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
          <input className="field !pl-10" placeholder="Rechercher : resto, 15, >50, mars…" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
        </div>
        <button onClick={() => setFiltersOpen(true)} aria-label="Filtres" className="press glass relative grid h-[50px] w-[50px] place-items-center rounded-2xl">
          <Icon name="SlidersHorizontal" size={19} />
          {activeFilters > 0 && <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-accent text-[11px] font-bold text-white">{activeFilters}</span>}
        </button>
      </div>
      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
        {PERIODS.map((p) => <Pill key={p.v} active={period === p.v} onClick={() => setPeriod(p.v)}>{p.l}</Pill>)}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Card className="!p-3"><p className="text-[12px] text-muted">Entrées</p><Money value={totals.inc} className="text-[18px] font-bold text-good" /></Card>
        <Card className="!p-3"><p className="text-[12px] text-muted">Sorties</p><Money value={-totals.exp} className="text-[18px] font-bold" /></Card>
      </div>

      {groups.length === 0 ? (
        <Empty icon="Receipt" title={q || activeFilters ? 'Aucun résultat' : 'Aucune opération'} text={q || activeFilters ? 'Essaie une autre recherche ou retire des filtres.' : 'Ajoute ta première dépense ou importe un relevé bancaire.'} action={q || activeFilters ? undefined : 'Ajouter'} onAction={() => useStore.getState().openAdd()} />
      ) : (
        <div className="mt-2">
          {groups.map(([date, txs]) => {
            const dayExp = sum(txs.map(spendValue))
            return (
              <div key={date}>
                <div className="flex items-center justify-between px-1 pb-1.5 pt-4">
                  <span className="text-[13px] font-semibold text-muted">{capitalize(date > t ? `${relDay(date, t)} · prévu` : relDay(date, t) === fmtDate(date, 'day') ? fmtDate(date, 'long') : relDay(date, t))}</span>
                  {dayExp > 0 && <Money value={-dayExp} className="text-[12.5px] text-muted" />}
                </div>
                <div className="glass overflow-hidden rounded-[20px]">
                  <AnimatePresence initial={false}>
                    {txs.map((x, i) => <SwipeRow key={x.id} first={i === 0} onDelete={() => del(x)} onClick={() => openEdit(x)} tx={x} label={label(x)} />)}
                  </AnimatePresence>
                </div>
              </div>
            )
          })}
          <p className="py-6 text-center text-[12px] text-faint">Glisse une opération vers la gauche pour la supprimer.</p>
        </div>
      )}

      <Sheet open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Filtres" footer={<div className="grid grid-cols-2 gap-2"><Button variant="secondary" onClick={() => { setKind('all'); setCat(''); setAcc('') }}>Réinitialiser</Button><Button onClick={() => setFiltersOpen(false)}>Afficher {list.length}</Button></div>}>
        <div className="space-y-4 py-2">
          <Field label="Type">
            <div className="flex flex-wrap gap-2">
              {([['all', 'Tout'], ['expense', 'Dépenses'], ['income', 'Revenus'], ['transfer', 'Transferts']] as const).map(([v, l]) => <Pill key={v} active={kind === v} onClick={() => setKind(v)}>{l}</Pill>)}
            </div>
          </Field>
          <Field label="Catégorie">
            <select className="field" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">Toutes</option>
              {alive(data.categories).map((c) => <option key={c.id} value={c.id}>{c.kind === 'income' ? '↘ ' : ''}{c.name}</option>)}
            </select>
          </Field>
          <Field label="Compte">
            <select className="field" value={acc} onChange={(e) => setAcc(e.target.value)}>
              <option value="">Tous</option>
              {alive(data.accounts).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        </div>
      </Sheet>
    </Page>
  )
}

function SwipeRow({ tx, label, onClick, onDelete, first }: { tx: Transaction; label: { title: string; sub: string; owed?: { amount: number; people: number } }; onClick: () => void; onDelete: () => void; first: boolean }) {
  const data = useData()
  const tc = data.settings.timeCost && isCompulsiveCandidate(data, tx) ? timeCost(data, tx.amount) : null
  const cost = tc ? (tc.days >= 1 ? `${Math.round(tc.days)} j` : `${Math.round(tc.hours)} h`) : ''
  const x = useMotionValue(0)
  const bg = useTransform(x, [-120, -40, 0], [1, 0.6, 0])
  const [dragging, setDragging] = useState(false)
  return (
    <motion.div layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0, transition: { duration: 0.25 } }} className={cx('relative', !first && 'border-t border-line')}>
      <motion.div style={{ opacity: bg }} className="absolute inset-0 flex items-center justify-end bg-bad pr-6 text-white"><Icon name="Trash2" size={20} /></motion.div>
      <motion.div
        drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0.7, right: 0 }} style={{ x }} dragDirectionLock
        onDragStart={() => setDragging(true)}
        onDragEnd={(_, info) => { setTimeout(() => setDragging(false), 50); if (info.offset.x < -110) onDelete() }}
        onClick={() => !dragging && onClick()}
        className="relative flex cursor-pointer items-center gap-3 bg-[var(--surface-solid)] px-4 py-3"
      >
        <TxIcon t={tx} />
        <div className="min-w-0 flex-1">
          <p className={cx('truncate text-[14.5px] font-medium', label.owed && 'text-bad')}>{label.title}</p>
          <p className="truncate text-[12.5px] text-muted">{label.sub}{tx.receiptId ? ' · 📎' : ''}{cost ? <span className="text-warn"> · ⏳ {cost}</span> : null}</p>
        </div>
        <Money value={tx.kind === 'expense' ? -tx.amount : tx.amount} sign={tx.kind !== 'transfer'} className={cx('text-[14.5px] font-semibold', tx.kind === 'income' && 'text-good', tx.kind === 'transfer' && 'text-muted')} />
      </motion.div>
    </motion.div>
  )
}

export { monthName, addDays, fmt }
