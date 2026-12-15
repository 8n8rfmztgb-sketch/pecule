import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { alive } from '../lib/finance'
import { buildImportRows, parseCsv, rowsToTransactions, type CsvMapping, type ImportRow, type ParsedCsv } from '../lib/csv'
import { fmt, fmtDate, nowIso, uid } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Field, Page, Segmented, cx } from '../components/ui'
import type { Transaction } from '../lib/types'

export default function ImportCsv() {
  const data = useData()
  const nav = useNavigate()
  const { replaceData, toast } = useStore.getState()
  const fileRef = useRef<HTMLInputElement>(null)
  const accounts = alive(data.accounts).filter((a) => !a.archived && a.type !== 'credit')
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '')
  const [parsed, setParsed] = useState<ParsedCsv | null>(null)
  const [mapping, setMapping] = useState<CsvMapping | null>(null)
  const [rows, setRows] = useState<ImportRow[]>([])
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')

  const load = async (f?: File) => {
    if (!f) return
    setError('')
    if (f.size > 5 * 1024 * 1024) { setError('Fichier trop volumineux (5 Mo maximum).'); return }
    try {
      let text = await f.text()
      if (text.includes('�')) text = new TextDecoder('windows-1252').decode(await f.arrayBuffer()) // relevés en ANSI
      const p = parseCsv(text)
      if (!p.rows.length) throw new Error('Aucune ligne détectée')
      setParsed(p); setMapping(p.mapping); setFileName(f.name)
      setRows(buildImportRows(p, p.mapping, data, accountId))
    } catch (e) {
      setError('Impossible de lire ce fichier. Vérifie qu’il s’agit bien d’un export CSV de ta banque.')
    }
  }

  const remap = (m: CsvMapping, acc = accountId) => {
    if (!parsed) return
    setMapping(m)
    setRows(buildImportRows(parsed, m, data, acc))
  }

  const toImport = rows.filter((r) => r.include && !r.error)
  const doImport = () => {
    const t = nowIso()
    const txs = rowsToTransactions(rows, accountId).map((x) => ({ ...x, id: uid(), createdAt: t, updatedAt: t })) as Transaction[]
    // Le solde du compte reste juste : les opérations antérieures à la date du solde saisi y sont déjà incluses.
    replaceData({ ...data, transactions: [...data.transactions, ...txs] })
    toast(`${txs.length} opération${txs.length > 1 ? 's' : ''} importée${txs.length > 1 ? 's' : ''}`)
    nav('/transactions')
  }

  const cats = alive(data.categories)
  const col = (label: string, key: keyof CsvMapping, allowNone = false) => mapping && parsed && (
    <Field label={label}>
      <select className="field" value={mapping[key] as number} onChange={(e) => remap({ ...mapping, [key]: Number(e.target.value) })}>
        {allowNone && <option value={-1}>—</option>}
        {parsed.headers.map((h, i) => <option key={i} value={i}>{h || `Colonne ${i + 1}`}</option>)}
      </select>
    </Field>
  )

  return (
    <Page title="Importer un relevé" back>
      <Card className="space-y-4">
        <Field label="Compte concerné">
          <select className="field" value={accountId} onChange={(e) => { setAccountId(e.target.value); if (mapping) remap(mapping, e.target.value) }}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" hidden onChange={(e) => load(e.target.files?.[0])} />
        <Button className="w-full" icon="FileUp" variant={parsed ? 'secondary' : 'primary'} onClick={() => fileRef.current?.click()}>{parsed ? `Changer de fichier (${fileName})` : 'Choisir un fichier CSV'}</Button>
        {error && <p className="text-[13px] text-bad">{error}</p>}
        {!parsed && <p className="text-[12.5px] leading-relaxed text-muted">Compatible avec les exports des banques françaises (séparateur « ; », montants « 1 234,56 », colonnes Débit/Crédit) et Revolut. Rien n’est envoyé sur Internet : l’analyse se fait sur ton téléphone.</p>}
      </Card>

      {parsed && mapping && (
        <>
          <Card className="mt-3 space-y-3">
            <p className="text-[14px] font-semibold">Colonnes détectées</p>
            <div className="grid grid-cols-2 gap-3">
              {col('Date', 'date')}
              {col('Libellé', 'label')}
            </div>
            <Segmented value={mapping.amount >= 0 ? 'one' : 'two'} onChange={(v) => remap({ ...mapping, amount: v === 'one' ? Math.max(0, mapping.debit, 2) : -1 })} options={[{ value: 'one', label: 'Colonne montant' }, { value: 'two', label: 'Débit / Crédit' }]} />
            {mapping.amount >= 0 ? col('Montant', 'amount') : <div className="grid grid-cols-2 gap-3">{col('Débit', 'debit', true)}{col('Crédit', 'credit', true)}</div>}
            <Field label="Format de date">
              <Segmented value={mapping.dateFormat} onChange={(v) => remap({ ...mapping, dateFormat: v })} options={[{ value: 'dmy', label: 'JJ/MM/AAAA' }, { value: 'ymd', label: 'AAAA-MM-JJ' }, { value: 'mdy', label: 'MM/JJ/AAAA' }]} />
            </Field>
          </Card>

          <div className="mt-3 flex flex-wrap gap-2 px-1">
            <Badge tone="good">{toImport.length} à importer</Badge>
            <Badge tone="warn">{rows.filter((r) => r.duplicate).length} doublon(s)</Badge>
            {rows.some((r) => r.error) && <Badge tone="bad">{rows.filter((r) => r.error).length} illisible(s)</Badge>}
          </div>

          <Card className="mt-2 !p-0">
            <div className="max-h-[48vh] overflow-y-auto">
              {rows.slice(0, 400).map((r, i) => (
                <div key={i} className={cx('flex items-center gap-2.5 border-b border-line px-3 py-2.5', (!r.include || r.error) && 'opacity-50')}>
                  <input type="checkbox" aria-label="Inclure" disabled={Boolean(r.error)} checked={r.include} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, include: e.target.checked } : x)))} className="h-5 w-5 accent-[var(--accent)]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium">{r.label || '—'}</p>
                    <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
                      {r.date ? fmtDate(r.date, 'day') : '?'}
                      <select value={r.categoryId ?? ''} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, categoryId: e.target.value } : x)))} className="max-w-[140px] truncate rounded-md bg-surface-2 px-1 py-0.5 text-[11.5px]">
                        {cats.filter((c) => c.kind === r.kind).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      {r.duplicate && <Badge tone="warn">doublon</Badge>}
                      {r.error && <Badge tone="bad">{r.error}</Badge>}
                    </div>
                  </div>
                  <span className={cx('num text-[13.5px] font-semibold', r.kind === 'income' && 'text-good')}>{r.kind === 'income' ? '+' : '−'}{fmt(r.amount)}</span>
                </div>
              ))}
            </div>
          </Card>
          <Button className="mt-3 w-full" icon="Check" disabled={!toImport.length || !accountId} onClick={doImport}>Importer {toImport.length} opération{toImport.length > 1 ? 's' : ''}</Button>
          <p className="mt-2 flex gap-2 px-2 text-[12px] leading-relaxed text-faint"><Icon name="Info" size={14} className="mt-0.5 shrink-0" />Les opérations antérieures à la date du solde saisi pour ce compte sont considérées comme déjà incluses dans ce solde : ton solde actuel ne sera pas faussé.</p>
        </>
      )}
    </Page>
  )
}
