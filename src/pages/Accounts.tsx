import { SpaceLinks } from '../components/SpaceLinks'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import type { Account } from '../lib/types'
import { accountBalance, alive, balanceSeries, balancesSummary, isDebt, isLiquid, isSavings } from '../lib/finance'
import { ACCOUNT_TYPES } from '../lib/defaults'
import { addDays, fmt, parseAmount, round2, today } from '../lib/utils'
import { BANK_PROVIDERS } from '../lib/bank'
import { QUINZAINE_TYPES, quinzaineInterest, quinzaineTip } from '../lib/wealth'
import { Icon } from '../components/icons'
import { Amount, Badge, Button, Card, CatIcon, Field, IconButton, Money, Page, SectionTitle, Sheet, SignedAmountInput, Toggle, cx, useConfirm } from '../components/ui'
import { Area, AreaChart, ResponsiveContainer } from '../components/charts'

const COLORS = ['#6366f1', '#34d399', '#38bdf8', '#fbbf24', '#f472b6', '#f97362', '#a78bfa', '#94a3b8']

export default function Accounts() {
  const data = useData()
  const nav = useNavigate()
  const [edit, setEdit] = useState<Partial<Account> | null>(null)
  const [bankInfo, setBankInfo] = useState(false)
  const bal = balancesSummary(data)
  const groups = [
    { title: 'Disponible', rows: bal.rows.filter((r) => isLiquid(r.account)), total: bal.liquid },
    { title: 'Épargne et placements', rows: bal.rows.filter((r) => isSavings(r.account)), total: bal.savings },
    { title: 'Crédits et dettes', rows: bal.rows.filter((r) => isDebt(r.account)), total: bal.debts },
  ]
  const archived = alive(data.accounts).filter((a) => a.archived)

  return (
    <Page title="Comptes" back right={<IconButton name="Plus" label="Nouveau compte" onClick={() => setEdit({ type: 'livret', color: COLORS[1], includeInNetWorth: true })} />}>
      <SpaceLinks space="epargne" />
      <Card className="text-center">
        <p className="text-[13px] text-muted">Patrimoine net</p>
        <Amount value={bal.netWorth} className="block text-[34px] font-bold" />
        <p className="text-[12.5px] text-muted">Disponible <Money value={bal.liquid} /> · Épargne <Money value={bal.savings} />{bal.debts < 0 && <> · Dettes <Money value={bal.debts} /></>}</p>
      </Card>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button variant="secondary" icon="ArrowLeftRight" onClick={() => useStore.getState().openAdd({ kind: 'transfer' })}>Transfert</Button>
        <Button variant="secondary" icon="FileUp" onClick={() => nav('/import')}>Import CSV</Button>
      </div>

      {groups.map((g) => g.rows.length > 0 && (
        <div key={g.title}>
          <SectionTitle>{g.title} · <Money value={g.total} /></SectionTitle>
          <div className="space-y-2.5">{g.rows.map((r, i) => <AccountCard key={r.account.id} a={r.account} balance={r.balance} delay={i * 0.04} onClick={() => setEdit(r.account)} />)}</div>
        </div>
      ))}

      {archived.length > 0 && (
        <>
          <SectionTitle>Archivés</SectionTitle>
          <Card className="!py-1">{archived.map((a) => <div key={a.id} onClick={() => setEdit(a)} className="press flex cursor-pointer justify-between py-2.5 text-[14px]"><span>{a.name}</span><Money value={accountBalance(data, a)} className="text-muted" /></div>)}</Card>
        </>
      )}

      <SectionTitle>Connexion bancaire</SectionTitle>
      <Card onClick={() => setBankInfo(true)} className="flex items-center gap-3">
        <CatIcon icon="Link2" color="var(--faint)" />
        <div className="flex-1"><p className="text-[14.5px] font-semibold">Synchronisation automatique</p><p className="text-[12.5px] text-muted">Non disponible pour l’instant · utilise l’import CSV</p></div>
        <Badge>Bientôt</Badge>
      </Card>

      <AccountSheet value={edit} onClose={() => setEdit(null)} />
      <Sheet open={bankInfo} onClose={() => setBankInfo(false)} title="Connexion bancaire">
        <div className="space-y-3 py-2 text-[14px] leading-relaxed">
          <p>Aucun fournisseur d’agrégation bancaire n’est intégré : <b>la synchronisation automatique ne fonctionne pas encore</b> et l’application ne prétend pas le contraire.</p>
          <p className="text-muted">L’architecture est prête : une interface « BankProvider » (code source, <code>src/lib/bank.ts</code>) permettra de brancher un agrégateur agréé DSP2 (par exemple GoCardless Bank Account Data, Powens ou Bridge). Les jetons d’accès seront stockés uniquement côté serveur, jamais dans l’application.</p>
          <div className="space-y-2">{BANK_PROVIDERS.map((p) => <div key={p.id} className="flex items-center justify-between rounded-2xl bg-surface-2 p-3"><span>{p.name}</span><Badge>{p.status === 'not_configured' ? 'Non configuré' : p.status}</Badge></div>)}</div>
          <p className="text-muted">En attendant, exporte un relevé CSV depuis l’application de ta banque ou de Revolut, puis importe-le ici : les doublons sont détectés automatiquement.</p>
        </div>
      </Sheet>
    </Page>
  )
}

function AccountCard({ a, balance, onClick, delay }: { a: Account; balance: number; onClick: () => void; delay: number }) {
  const data = useData()
  const series = useMemo(() => balanceSeries(data, [a], addDays(today(), -29), today()), [data, a])
  return (
    <Card delay={delay} onClick={onClick} className="relative overflow-hidden !p-0">
      <div className="flex items-center gap-3 p-3.5">
        <CatIcon icon={ACCOUNT_TYPES[a.type]?.icon} color={a.color} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{a.name}</p>
          <p className="text-[12px] text-muted">{ACCOUNT_TYPES[a.type]?.label}{a.rate ? ` · ${String(a.rate).replace('.', ',')} %` : ''}{!a.includeInNetWorth ? ' · hors patrimoine' : ''}</p>
        </div>
        <Money value={balance} className={cx('text-[17px] font-bold', balance < 0 && 'text-bad')} />
      </div>
      <div className="pointer-events-none h-10 opacity-70">
        <ResponsiveContainer>
          <AreaChart data={series} margin={{ top: 2, bottom: 0, left: 0, right: 0 }}>
            <defs><linearGradient id={'acc' + a.id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={a.color} stopOpacity={0.35} /><stop offset="100%" stopColor={a.color} stopOpacity={0} /></linearGradient></defs>
            <Area dataKey="value" type="monotone" stroke={a.color} strokeWidth={1.6} fill={`url(#acc${a.id})`} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}

function AccountSheet({ value, onClose }: { value: Partial<Account> | null; onClose: () => void }) {
  const data = useData()
  const { upsert, remove, toast } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [f, setF] = useState<Partial<Account>>({})
  const [balance, setBalance] = useState('')
  // Texte saisi tel quel : convertir à chaque frappe effaçait la virgule (« 2, » devenait « 2 »)
  const [rateStr, setRateStr] = useState('')
  const [ceilStr, setCeilStr] = useState('')
  const [k, setK] = useState('')
  const key = value ? value.id ?? 'new' : ''
  const current = value?.id ? accountBalance(data, value as Account) : 0
  if (key !== k) {
    setK(key)
    if (value) {
      setF(value)
      // Un crédit s'affiche en positif (capital restant dû) ; un compte à découvert garde son signe moins
      setBalance(value.id ? String(value.type === 'credit' ? Math.abs(current) : current).replace('.', ',') : '')
      setRateStr(value.rate !== undefined ? String(value.rate).replace('.', ',') : '')
      setCeilStr(value.ceiling !== undefined ? String(value.ceiling).replace('.', ',') : '')
    }
  }
  const b = parseAmount(balance || '0')
  const valid = f.name?.trim() && f.type && Number.isFinite(b)
  const save = () => {
    if (!valid) return
    // Changement de taux : on garde l'ancien dans l'historique pour que les intérêts restent justes
    const prevRate = value?.rate
    if (f.id && f.rate !== undefined && prevRate !== undefined && f.rate !== prevRate) {
      const hist = f.rateHistory?.length ? f.rateHistory : [{ from: '2000-01-01', rate: prevRate }]
      f.rateHistory = [...hist.filter((h) => h.from !== today()), { from: today(), rate: f.rate }]
    }
    const signed = f.type === 'credit' ? -Math.abs(b) : b
    if (f.id && round2(signed) === round2(current)) {
      upsert('accounts', { ...f, name: f.name!.trim() } as any)
    } else {
      // Nouveau solde de référence « à cet instant » : aucune dépense fictive n'est créée
      upsert('accounts', { ...f, name: f.name!.trim(), initialBalance: round2(signed), balanceDate: today(), balanceSetAt: new Date().toISOString() } as any)
    }
    toast(f.id ? 'Compte mis à jour' : 'Compte créé')
    onClose()
  }
  const used = f.id ? data.transactions.some((t) => !t.deleted && (t.accountId === f.id || t.toAccountId === f.id)) : false
  return (
    <Sheet open={Boolean(value)} onClose={onClose} title={f.id ? 'Modifier le compte' : 'Nouveau compte'} full footer={
      <div className="flex gap-2">
        {f.id && <Button variant="danger" icon={used ? 'Layers' : 'Trash2'} className="w-14 !px-0" onClick={async () => {
          if (used) { upsert('accounts', { ...(f as Account), archived: !f.archived }); toast(f.archived ? 'Compte réactivé' : 'Compte archivé (historique conservé)'); onClose(); return }
          if (await confirm({ title: 'Supprimer ce compte ?', confirm: 'Supprimer', danger: true })) { remove('accounts', f.id!); onClose() }
        }}><span className="sr-only">{used ? 'Archiver' : 'Supprimer'}</span></Button>}
        <Button className="flex-1" onClick={save} disabled={!valid}>Enregistrer</Button>
      </div>}>
      {node}
      <div className="space-y-4 py-2">
        <Field label="Nom"><input className="field" value={f.name ?? ''} maxLength={40} placeholder="Ex. LDDS, PEA, Lydia…" onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Type">
          <select className="field" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as any })}>
            {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <Field label={f.type === 'credit' ? 'Capital restant dû aujourd’hui' : 'Solde actuel'} hint={f.id ? 'Modifier ce montant ajuste le solde sans créer de dépense.' : undefined}>
          <SignedAmountInput value={balance} onChange={setBalance} />
        </Field>
        {(f.type === 'livret' || f.type === 'livret_a' || f.type === 'lep') && (
          <Field label="Plafond de dépôt (€)" hint="Indiqué par ta banque ou sur service-public.fr. Sert à t’alerter quand le livret est plein."><input className="field" inputMode="decimal" value={ceilStr} onChange={(e) => { const t = e.target.value.replace(/[^0-9.,]/g, ''); setCeilStr(t); const v = parseAmount(t); setF((x) => ({ ...x, ceiling: t && Number.isFinite(v) ? v : undefined })) }} /></Field>
        )}
        {(f.type === 'livret' || f.type === 'livret_a' || f.type === 'lep' || f.type === 'placement' || f.type === 'credit') && (
          <Field label="Taux annuel (%)"><input className="field" inputMode="decimal" placeholder="Ex. 2,4" value={rateStr} onChange={(e) => { const t = e.target.value.replace(/[^0-9.,]/g, ''); setRateStr(t); const v = parseAmount(t); setF((x) => ({ ...x, rate: t && Number.isFinite(v) ? v : undefined })) }} /></Field>
        )}
        {(f.type === 'livret' || f.type === 'livret_a' || f.type === 'lep' || f.type === 'placement') && (
          <Field label="Date d’échéance (facultatif)" hint="Pour un PEL, un compte à terme… Je te préviens un mois avant, puis le jour même.">
            <input type="date" className="field" value={f.maturityDate ?? ''} onChange={(e) => setF({ ...f, maturityDate: e.target.value || undefined })} />
          </Field>
        )}
        {f.id && QUINZAINE_TYPES.has(f.type ?? '') && (f.rate || f.rateHistory?.length) ? <InterestPanel account={f as Account} /> : null}
        <Field label="Couleur">
          <div className="flex gap-2">{COLORS.map((c) => <button key={c} aria-label={c} onClick={() => setF({ ...f, color: c })} className={cx('h-8 w-8 rounded-full ring-offset-2 ring-offset-[var(--surface-solid)]', f.color === c && 'ring-2 ring-ink')} style={{ background: c }} />)}</div>
        </Field>
        <Toggle checked={f.includeInNetWorth !== false} onChange={(v) => setF({ ...f, includeInNetWorth: v })} label="Inclure dans le patrimoine" />
      </div>
    </Sheet>
  )
}

/** Intérêts de l'année, calculés par quinzaine, et conseil de date pour verser ou retirer */
function InterestPanel({ account }: { account: Account }) {
  const data = useData()
  const year = Number(today().slice(0, 4))
  const r = useMemo(() => quinzaineInterest(data, account, year, today()), [data, account, year])
  const tip = quinzaineTip(today())
  return (
    <div className="rounded-2xl bg-surface-2 p-3.5 ring-1 ring-line">
      <p className="text-[14px] font-semibold">Intérêts {year} (calcul par quinzaine)</p>
      <div className="mt-2 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-[var(--surface-solid)] py-2"><p className="text-[11px] text-muted">Déjà acquis</p><Money value={r.earned} className="text-[15px] font-bold text-good" /></div>
        <div className="rounded-xl bg-[var(--surface-solid)] py-2"><p className="text-[11px] text-muted">Estimés sur l’année</p><Money value={r.total} className="text-[15px] font-bold" /></div>
      </div>
      <p className="mt-2 text-[12.5px] leading-snug text-muted">{tip.deposit}</p>
      <p className="mt-1 text-[12.5px] leading-snug text-muted">{tip.withdraw}</p>
      <p className="mt-1.5 text-[11.5px] text-faint">Estimation sans nouveau mouvement d’ici décembre. Les intérêts sont versés par la banque en fin d’année.</p>
    </div>
  )
}

export { fmt }