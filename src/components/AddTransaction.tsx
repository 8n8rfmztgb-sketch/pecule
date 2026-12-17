import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import type { Transaction, TxKind } from '../lib/types'
import { alive, budgetStatus, goalSaved } from '../lib/finance'
import { PAYMENT_METHODS } from '../lib/defaults'
import { addDays, fmt, parseAmount, round2, today } from '../lib/utils'
import { compressImage, deleteReceipt, loadReceiptUrl, saveReceipt } from '../lib/receipts'
import { authedFetch, cloudConfigured } from '../lib/supabase'
import { parseExpress } from '../lib/express'
import { CURRENCIES, CURRENCY_SYMBOL, lastCurrency, rateToEur, rememberCurrency } from '../lib/fx'
import { Icon } from './icons'
import { AdvisorBubble } from './AssistantOrb'
import { transferAdvice } from '../lib/advisor'
import { isCompulsiveCandidate, timeCost } from '../lib/extras'
import { createSharedIous, iousForTx, saveSharedChanges, type SharedPerson } from '../lib/shared'
import { ReimbursePicker, SharedEditor, SharedManage } from './SharedExpense'
import { Button, CatIcon, Field, Pill, Segmented, Sheet, Toggle, cx, haptic, spring, useConfirm } from './ui'

import { splitAmounts } from '../lib/shared'
const splitAmountsSafe = (a: number, n: number) => (Number.isFinite(a) && a > 0 ? splitAmounts(a, n).myShare : 0)

export function AddTransactionSheet() {
  const sheet = useStore((s) => s.addSheet)
  const close = useStore((s) => s.closeAdd)
  return (
    <Sheet open={sheet.open} onClose={close} title={sheet.edit ? "Modifier l'opération" : 'Nouvelle opération'} full>
      {sheet.open && <AddForm key={sheet.edit?.id ?? 'new'} edit={sheet.edit} initialKind={sheet.kind ?? 'expense'} preset={sheet.preset} onDone={close} />}
    </Sheet>
  )
}

function AddForm({ edit, initialKind, preset, onDone }: { edit?: Transaction; initialKind: TxKind; preset?: Partial<Transaction>; onDone: () => void }) {
  const data = useStore((s) => s.data!)
  const { upsert, remove, restore, toast, setCelebrate } = useStore.getState()
  const [confirm, confirmNode] = useConfirm()
  const src = { ...preset, ...edit }
  const [kind, setKind] = useState<TxKind>(edit?.kind ?? initialKind)
  const [amountStr, setAmountStr] = useState(src.currency && src.originalAmount ? String(src.originalAmount).replace('.', ',') : src.amount ? String(src.amount).replace('.', ',') : '')
  // Devise étrangère : le montant saisi est converti en euros au taux du jour (modifiable)
  const [currency, setCurrency] = useState<string>(src.currency ?? (edit ? 'EUR' : lastCurrency()))
  const [rateStr, setRateStr] = useState(src.currency && src.originalAmount ? String(Math.round((src.amount ?? 0) / src.originalAmount * 10000) / 10000).replace('.', ',') : '')
  const [rateInfo, setRateInfo] = useState<{ live: boolean; day: string } | null>(null)
  useEffect(() => {
    if (currency === 'EUR' || (edit?.currency === currency && rateStr)) return
    let alive = true
    void rateToEur(currency).then((r) => { if (!alive) return; if (r) { setRateStr(String(Math.round(r.rate * 10000) / 10000).replace('.', ',')); setRateInfo({ live: r.live, day: r.day }) } else setRateInfo(null) })
    return () => { alive = false }
  }, [currency]) // eslint-disable-line react-hooks/exhaustive-deps
  const accounts = alive(data.accounts).filter((a) => !a.archived)
  const liquid = accounts.filter((a) => a.type !== 'credit')
  const [accountId, setAccountId] = useState(src.accountId ?? liquid[0]?.id ?? '')
  const [toAccountId, setToAccountId] = useState(src.toAccountId ?? accounts.find((a) => a.type === 'livret_a' || a.type === 'livret')?.id ?? '')
  const cats = alive(data.categories).filter((c) => c.kind === (kind === 'income' ? 'income' : 'expense'))
  const [categoryId, setCategoryId] = useState<string | undefined>(src.categoryId)
  const [subcategory, setSub] = useState<string | undefined>(src.subcategory)
  const [date, setDate] = useState(src.date ?? today())
  const [description, setDescription] = useState(src.description ?? '')
  const [payment, setPayment] = useState(src.paymentMethod ?? 'carte')
  const [recurring, setRecurring] = useState(Boolean(src.recurring))
  const [impulse, setImpulse] = useState(Boolean(src.impulse))
  const hasShared = edit ? iousForTx(data, edit.id).length > 0 : false
  const [shared, setShared] = useState(Boolean(src.shared))
  const [participants, setParticipants] = useState(src.shared?.participants ?? 2)
  const [names, setNames] = useState<string[]>([])
  const [people, setPeople] = useState<SharedPerson[]>(() => (edit ? iousForTx(data, edit.id) : []).map((i) => ({ key: i.id, iouId: i.id, name: i.person, settled: Boolean(i.settledAt), paid: i.amount })))
  const [isRefund, setIsRefund] = useState(Boolean(src.reimbursesTxId))
  const [refundOf, setRefundOf] = useState<string | undefined>(src.reimbursesTxId)
  const [payer, setPayer] = useState<string | undefined>()
  const [goalId, setGoalId] = useState<string | undefined>(src.goalId)
  const [receiptId, setReceiptId] = useState(src.receiptId)
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null)
  const [more, setMore] = useState(Boolean(edit))
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (!edit) setTimeout(() => inputRef.current?.focus(), 350) }, [])
  useEffect(() => { if (receiptId) loadReceiptUrl(receiptId).then(setReceiptUrl) }, [receiptId])
  useEffect(() => {
    if (!edit && kind !== 'transfer' && !cats.some((c) => c.id === categoryId)) { setCategoryId(undefined); setSub(undefined) }
    if (kind === 'income') setPayment('virement')
  }, [kind])

  const typed = parseAmount(amountStr)
  const fxRate = currency === 'EUR' ? 1 : parseAmount(rateStr)
  const amount = currency === 'EUR' ? typed : round2(typed * fxRate)
  const cat = cats.find((c) => c.id === categoryId)
  const goals = alive(data.goals).filter((g) => !g.archived && !g.achievedAt)

  // Scan d'un ticket : la photo compressée est lue par Gemini côté serveur, puis gardée comme justificatif
  const userEmail = useStore((st) => st.userEmail)
  const canScan = cloudConfigured && Boolean(userEmail) && !edit && kind === 'expense'
  const scanRef = useRef<HTMLInputElement>(null)
  const [scanning, setScanning] = useState(false)
  const startScan = async () => {
    let ok = false
    try { ok = localStorage.getItem('pecule-scan-ok') === '1' } catch { /* */ }
    if (!ok) {
      ok = await confirm({ title: 'Scanner un ticket ?', text: 'La photo du ticket est envoyée à Gemini (Google) uniquement pour lire le total, la date et le magasin. Google n’entraîne pas ses modèles dessus (offre payante) et peut la conserver un temps limité selon ses conditions. Une copie est gardée comme justificatif, comme tes autres photos (sur ton téléphone, et dans ton compte si tu es connecté). Rien n’est enregistré sans ta validation : vérifie toujours le montant proposé.', confirm: 'J’accepte' })
      if (!ok) return
      try { localStorage.setItem('pecule-scan-ok', '1') } catch { /* */ }
    }
    scanRef.current?.click()
  }
  const onScan = async (f?: File) => {
    if (!f) return
    setScanning(true); setErr('')
    try {
      const blob = await compressImage(f)
      const b64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(blob) })
      const resp = await authedFetch('scan-receipt', { method: 'POST', body: JSON.stringify({ image: b64, mime: 'image/jpeg' }) })
      const out = await resp.json().catch(() => ({}))
      const cur = String(out.currency || 'EUR')
      if (!resp.ok || !out.total) { setErr(out.error || 'Total introuvable sur ce ticket : saisis-le à la main.'); haptic(30) }
      else if (!(CURRENCIES as readonly string[]).includes(cur)) { setErr(`Devise ${cur} non prise en charge : saisis le montant en euros.`); haptic(30) }
      else {
        // La devise lue sur le ticket s'applique toujours, euros compris
        setCurrency(cur)
        setAmountStr(String(out.total).replace('.', ','))
        if (out.date && out.date <= today()) setDate(out.date)
        if (out.merchant && !description) setDescription(out.merchant)
        const c = out.category && cats.find((x) => x.name.toLowerCase() === String(out.category).toLowerCase())
        if (c && !categoryId) { setCategoryId(c.id); setSub(c.subcategories.length === 1 ? c.subcategories[0] : undefined) }
        toast('Ticket lu : vérifie le montant avant d’enregistrer', 'info')
        haptic()
      }
      const id = receiptId ?? crypto.randomUUID()
      await saveReceipt(id, blob); setReceiptId(id); setReceiptUrl(URL.createObjectURL(blob))
    } catch {
      setErr('Lecture impossible pour le moment (connexion ?)')
    } finally { setScanning(false); if (scanRef.current) scanRef.current.value = '' }
  }

  const [express, setExpress] = useState('')
  const applyExpress = () => {
    const e = parseExpress(express, alive(data.categories), today())
    if (!e.amount) { setErr('Je n’ai pas trouvé de montant : écris par exemple « café 3,50 »'); haptic(30); return }
    setKind(e.kind)
    setAmountStr(String(e.amount).replace('.', ','))
    setDate(e.date)
    if (e.label) setDescription(e.label)
    if (e.categoryId) { setCategoryId(e.categoryId); setSub(e.subcategory) }
    setExpress(''); setErr(''); haptic()
  }

  const onPhoto = async (f?: File) => {
    if (!f) return
    const blob = await compressImage(f)
    const id = receiptId ?? crypto.randomUUID()
    await saveReceipt(id, blob)
    setReceiptId(id)
    setReceiptUrl(URL.createObjectURL(blob))
    haptic()
  }

  const submit = () => {
    if (currency !== 'EUR' && !(fxRate > 0)) { setErr('Indique le taux de change'); haptic(30); return }
    if (!Number.isFinite(amount) || amount <= 0) { setErr('Saisis un montant supérieur à 0'); haptic(30); return }
    if (amount > 1_000_000) { setErr('Montant trop élevé'); return }
    const refundTx = kind === 'income' && isRefund && refundOf ? data.transactions.find((t) => t.id === refundOf) : undefined
    if (kind === 'income' && isRefund && !refundTx) { setErr('Choisis la dépense remboursée'); haptic(30); return }
    if (kind !== 'transfer' && !categoryId && !refundTx) { setErr('Choisis une catégorie'); haptic(30); return }
    if (kind === 'transfer' && (!toAccountId || toAccountId === accountId)) { setErr('Choisis deux comptes différents'); return }
    if (!accountId) { setErr('Crée d’abord un compte'); return }
    const tx: Partial<Transaction> = {
      ...(edit ?? {}),
      kind, amount, date, accountId, description: description.trim(),
      currency: currency !== 'EUR' && kind !== 'transfer' ? currency : undefined,
      fxRate: currency !== 'EUR' && kind !== 'transfer' ? fxRate : undefined,
      fxDate: currency !== 'EUR' && kind !== 'transfer' ? (rateInfo?.day || edit?.fxDate || today()) : undefined,
      originalAmount: currency !== 'EUR' && kind !== 'transfer' ? round2(typed) : undefined,
      categoryId: kind === 'transfer' ? undefined : refundTx ? refundTx.categoryId : categoryId,
      subcategory: kind === 'transfer' ? undefined : refundTx ? refundTx.subcategory : subcategory,
      reimbursesTxId: refundTx?.id,
      shared: kind === 'expense' && shared && !hasShared ? { participants, myShare: splitAmountsSafe(amount, participants) } : kind === 'expense' && hasShared ? edit?.shared : undefined,
      toAccountId: kind === 'transfer' ? toAccountId : undefined,
      goalId: kind === 'transfer' ? goalId : undefined,
      paymentMethod: kind === 'transfer' ? 'virement' : (payment as any),
      recurring: kind === 'expense' ? recurring : undefined,
      impulse: kind === 'expense' && impulse ? true : undefined,
      receiptId,
    }
    const goalBefore = goalId ? data.goals.find((g) => g.id === goalId) : undefined
    const before = goalBefore ? goalSaved(data, goalBefore) : 0
    const id = upsert('transactions', tx as any)
    // Photo retirée ou remplacée : l'ancienne est supprimée de l'appareil et du cloud
    if (edit?.receiptId && edit.receiptId !== receiptId) void deleteReceipt(edit.receiptId)
    // Remboursement saisi à la main : la personne choisie passe en « Reçu », liée à cette opération
    if (!edit && kind === 'income' && refundTx && payer) {
      const iou = useStore.getState().data!.ious.find((i) => i.id === payer && !i.settledAt)
      if (iou) upsert('ious', { ...iou, settledAt: new Date().toISOString(), settledTxId: id })
    }
    if (edit && hasShared) {
      if (kind === 'expense') {
        const label = description.trim() || cat?.name || 'Dépense partagée'
        const plan = saveSharedChanges(id, amount, people, label, date)
        const cur = useStore.getState().data!.transactions.find((t) => t.id === id)!
        upsert('transactions', { ...cur, shared: people.length ? { participants: plan.n, myShare: plan.myShare } : undefined })
      } else {
        // L'opération n'est plus une dépense : les remboursements encore attendus n'ont plus lieu d'être
        for (const i of iousForTx(useStore.getState().data!, id)) if (!i.settledAt) remove('ious', i.id)
      }
    }
    if (kind === 'expense' && shared && !hasShared) {
      const saved = useStore.getState().data!.transactions.find((t) => t.id === id)!
      createSharedIous(saved, participants, names, description.trim() || cat?.name || 'Dépense partagée')
    }
    setSaved(true)
    haptic(15)

    const after = useStore.getState().data!
    // Réactions immédiates : budget, objectif atteint
    if (kind === 'expense' && categoryId) {
      const b = alive(after.budgets).find((b) => b.categoryId === categoryId && (!b.subcategory || b.subcategory === subcategory))
      if (b) {
        const st = budgetStatus(after, b)
        if (st.state === 'over') setTimeout(() => toast(`Budget ${st.label} dépassé de ${fmt(-st.remaining)}`, 'error'), 700)
        else if (st.state === 'watch') setTimeout(() => toast(`Budget ${st.label} : il reste ${fmt(st.remaining)}`, 'info'), 700)
      }
    }
    if (goalBefore) {
      const g = after.goals.find((x) => x.id === goalId)!
      const now = goalSaved(after, g)
      if (before < g.target && now >= g.target) {
        upsert('goals', { ...g, achievedAt: new Date().toISOString() })
        setTimeout(() => setCelebrate({ title: 'Objectif atteint !', subtitle: `« ${g.name} » : ${fmt(now)} réunis. Tu peux être fier de toi.` }), 500)
      }
    }
    setTimeout(() => {
      onDone()
      toast(edit ? 'Opération modifiée' : kind === 'expense' ? `Dépense de ${fmt(amount)} ajoutée` : kind === 'income' ? `Revenu de ${fmt(amount)} ajouté` : 'Transfert enregistré', 'success', edit ? undefined : () => { remove('transactions', id); for (const i of iousForTx(useStore.getState().data!, id)) remove('ious', i.id) })
    }, 420)
  }

  const del = async () => {
    if (!edit) return
    if (!(await confirm({ title: 'Supprimer cette opération ?', text: 'Elle sera retirée de tes soldes et statistiques.', confirm: 'Supprimer', danger: true }))) return
    // Opération venue d'une échéance : ignorer aussi l'échéance, ou la garder prévue (le paiement aura bien lieu)
    const rec = edit.recurringId && edit.occurrence ? alive(data.recurrings).find((r) => r.id === edit.recurringId) : undefined
    let skipped = false
    if (rec && !rec.skipped?.includes(edit.occurrence!)) {
      skipped = await confirm({ title: 'Et l’échéance prévue ?', text: `Cette opération vient de « ${rec.name} ». Si ce paiement n’a pas eu lieu, ignore l’échéance du ${edit.occurrence!.split('-').reverse().join('/')} : elle ne sera plus attendue. Sinon, elle restera prévue dans tes échéances.`, confirm: 'Ignorer l’échéance', cancel: 'La garder prévue' })
      if (skipped) useStore.getState().skipOccurrence(rec, edit.occurrence!)
    }
    remove('transactions', edit.id)
    onDone()
    toast('Opération supprimée', 'success', () => {
      restore('transactions', edit.id)
      const r2 = skipped && alive(useStore.getState().data!.recurrings).find((r) => r.id === rec!.id)
      if (r2) useStore.getState().upsert('recurrings', { ...r2, skipped: (r2.skipped ?? []).filter((d) => d !== edit.occurrence) })
    })
  }

  const quick = data.settings.quickAdds

  return (
    <div className="space-y-5 pb-6">
      {confirmNode}
      <Segmented value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Dépense' }, { value: 'income', label: 'Revenu' }, { value: 'transfer', label: 'Transfert' }]} />

      {/* Saisie express : une phrase, tout se remplit (sur le téléphone, sans IA) */}
      {!edit && (
        <form onSubmit={(e) => { e.preventDefault(); applyExpress() }} className="flex gap-2">
          <input className="field flex-1 !py-2.5 text-[14px]" placeholder="Écris : café 3,50 hier" aria-label="Saisie express" value={express} onChange={(e) => setExpress(e.target.value)} enterKeyHint="go" />
          {express.trim() && <Button size="sm" type="submit" icon="Zap">Remplir</Button>}
        </form>
      )}

      {/* Montant */}
      <div className="flex flex-col items-center pt-2">
        <div className="flex items-baseline justify-center gap-1">
          <span className={cx('text-[26px] font-semibold', kind === 'income' ? 'text-good' : 'text-muted')}>{kind === 'expense' ? '−' : kind === 'income' ? '+' : ''}</span>
          <input
            ref={inputRef}
            inputMode="decimal"
            enterKeyHint="done"
            aria-label="Montant"
            placeholder="0"
            value={amountStr}
            onChange={(e) => { setErr(''); setAmountStr(e.target.value.replace(/[^0-9.,]/g, '')) }}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            style={{ width: `${Math.min(9, Math.max(1, amountStr.length || 1)) * 0.62 + 0.2}em` }}
            className="num max-w-[72vw] bg-transparent text-center text-[52px] font-bold tracking-tight outline-none placeholder:text-faint"
          />
          <button type="button" aria-label={`Devise : ${currency}. Changer`} onClick={() => { const i = CURRENCIES.indexOf(currency as any); const next = CURRENCIES[(i + 1) % CURRENCIES.length]; setCurrency(next); rememberCurrency(next); haptic(5) }}
            className={cx('press rounded-lg px-1 text-[30px] font-semibold', currency === 'EUR' ? 'text-muted' : 'text-accent')}>{CURRENCY_SYMBOL[currency] ?? currency}</button>
        </div>
        {canScan && (
          <>
            <input ref={scanRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onScan(e.target.files?.[0])} />
            <button type="button" onClick={startScan} disabled={scanning} className="press mt-1 flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1.5 text-[12.5px] font-semibold text-accent ring-1 ring-line disabled:opacity-60">
              <Icon name={scanning ? 'Loader' : 'ScanLine'} size={14} className={scanning ? 'animate-spin' : ''} /> {scanning ? 'Lecture du ticket…' : 'Scanner un ticket'}
            </button>
          </>
        )}
        {currency !== 'EUR' && kind !== 'transfer' && (
          <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-muted">
            <span>1 {currency} =</span>
            <input className="num w-[70px] rounded-lg bg-surface-2 px-2 py-1 text-center text-[12.5px] font-semibold ring-1 ring-line" inputMode="decimal" aria-label="Taux de change" value={rateStr} onChange={(e) => setRateStr(e.target.value.replace(/[^0-9.,]/g, ''))} />
            <span>€{Number.isFinite(amount) && amount > 0 ? ` · soit ${fmt(amount)}` : ''}</span>
            {rateInfo && <span className={rateInfo.live ? 'text-faint' : 'text-warn'}>{rateInfo.live ? `(BCE du ${rateInfo.day.split('-').reverse().join('/')})` : '(dernier taux connu)'}</span>}
          </div>
        )}
        <AnimatePresence>
          {kind === 'expense' && data.settings.timeCost && Number.isFinite(amount) && amount > 0 && isCompulsiveCandidate(data, { kind, amount, categoryId, subcategory, impulse }) && timeCost(data, amount) && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1 flex items-center gap-1.5 rounded-full bg-warn/12 px-3 py-1 text-[12.5px] font-semibold text-warn">
              <Icon name="Hourglass" size={13} /> {timeCost(data, amount)!.text}
            </motion.p>
          )}
        </AnimatePresence>
        <AnimatePresence>{err && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-[13px] font-medium text-bad">{err}</motion.p>}</AnimatePresence>
      </div>

      {kind === 'expense' && !edit && quick.length > 0 && (
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
          {quick.map((q) => (
            <Pill key={q.id} onClick={() => { setAmountStr(String(q.amount).replace('.', ',')); setCategoryId(q.categoryId); setSub(q.subcategory); setDescription(q.label) }}>
              ⚡ {q.label} · {fmt(q.amount)}
            </Pill>
          ))}
        </div>
      )}

      {kind === 'transfer' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
            <Field label="Depuis">
              <select className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <button type="button" aria-label="Inverser" onClick={() => { setAccountId(toAccountId); setToAccountId(accountId) }} className="press mb-2 grid h-9 w-9 place-items-center rounded-full bg-surface-2"><Icon name="ArrowLeftRight" size={16} /></button>
            <Field label="Vers">
              <select className="field" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">—</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </div>
          <AdvisorBubble advice={toAccountId ? transferAdvice(data, toAccountId, amount) : null} onApply={(id) => { setToAccountId(id); setGoalId(undefined); toast('Destination changée', 'info') }} />
          {goals.length > 0 && (
            <Field label="Affecter à un objectif (facultatif)" hint="Les transferts ne sont jamais comptés comme des dépenses.">
              <select className="field" value={goalId ?? ''} onChange={(e) => {
                const g = goals.find((x) => x.id === e.target.value)
                setGoalId(g?.id)
                if (g?.accountId) setToAccountId(g.accountId)
              }}>
                <option value="">Aucun</option>
                {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </Field>
          )}
        </div>
      ) : kind === 'income' && isRefund ? null : (
        <div>
          <p className="mb-2 px-1 text-[12.5px] font-medium text-muted">Catégorie</p>
          <div className="grid grid-cols-4 gap-2">
            {cats.map((c) => (
              <motion.button
                type="button" key={c.id} whileTap={{ scale: 0.92 }}
                onClick={() => { haptic(5); setErr(''); setCategoryId(c.id); setSub(c.subcategories.length === 1 ? c.subcategories[0] : undefined) }}
                className={cx('relative flex flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 ring-1 transition', categoryId === c.id ? 'bg-surface-2 ring-accent' : 'ring-transparent')}
              >
                <CatIcon icon={c.icon} color={c.color} size={38} />
                <span className="line-clamp-1 text-[11px] font-medium leading-tight">{c.name}</span>
                {categoryId === c.id && <motion.span layoutId="cat-check" transition={spring} className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-accent text-white"><Icon name="Check" size={11} strokeWidth={3} /></motion.span>}
              </motion.button>
            ))}
          </div>
          {cat && cat.subcategories.length > 0 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
              {cat.subcategories.map((s) => <Pill key={s} active={subcategory === s} onClick={() => setSub(subcategory === s ? undefined : s)}>{s}</Pill>)}
            </motion.div>
          )}
        </div>
      )}

      {kind === 'expense' && (edit && hasShared ? <SharedManage tx={edit} amount={amount} people={people} setPeople={setPeople} /> : <SharedEditor amount={amount} on={shared} setOn={setShared} participants={participants} setParticipants={setParticipants} names={names} setNames={setNames} />)}
      {kind === 'income' && <ReimbursePicker on={isRefund} setOn={setIsRefund} value={refundOf} setValue={setRefundOf} payer={edit ? undefined : payer} setPayer={edit ? undefined : setPayer} onPayer={(name, amt) => { setAmountStr(String(amt).replace('.', ',')); setDescription(`Remboursement de ${name}`); setErr('') }} />}

      <div className="flex gap-2">
        {[{ l: "Aujourd'hui", v: today() }, { l: 'Hier', v: addDays(today(), -1) }].map((d) => <Pill key={d.l} active={date === d.v} onClick={() => setDate(d.v)}>{d.l}</Pill>)}
        <input type="date" aria-label="Date" value={date} max={addDays(today(), 366)} onChange={(e) => e.target.value && setDate(e.target.value)} className="field !w-auto flex-1 !py-1.5 text-[14px]" />
      </div>

      <Field label="Description">
        <input className="field" placeholder={kind === 'income' ? 'Ex. Remboursement' : 'Ex. Courses de la semaine'} value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} />
      </Field>

      {kind !== 'transfer' && (
        <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-1 px-1 text-[13px] font-semibold text-accent">
          <Icon name="SlidersHorizontal" size={15} /> {more ? 'Moins d’options' : 'Compte, paiement, justificatif…'}
        </button>
      )}

      <AnimatePresence initial={false}>
        {more && kind !== 'transfer' && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="space-y-4 overflow-hidden">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Compte">
                <select className="field" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                  {liquid.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="Moyen de paiement">
                <select className="field" value={payment} onChange={(e) => setPayment(e.target.value as any)}>
                  {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
            </div>
            {kind === 'expense' && <Toggle checked={recurring} onChange={setRecurring} label="Dépense récurrente" desc={recurring ? 'Revient régulièrement' : 'Dépense exceptionnelle'} />}
            {kind === 'expense' && <Toggle checked={impulse} onChange={setImpulse} label="Achat impulsif" desc="Affiche son coût en temps et alimente tes statistiques" />}
            <div>
              <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
              {receiptUrl ? (
                <div className="relative overflow-hidden rounded-2xl ring-1 ring-line">
                  <img src={receiptUrl} alt="Justificatif" className="max-h-56 w-full object-cover" />
                  <button type="button" onClick={() => { setReceiptId(undefined); setReceiptUrl(null) }} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white"><Icon name="X" size={16} /></button>
                </div>
              ) : (
                <Button variant="secondary" icon="Camera" className="w-full" onClick={() => fileRef.current?.click()}>Photo du justificatif</Button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex gap-2 pt-1">
        {edit && <Button variant="danger" icon="Trash2" onClick={del} className="w-14 !px-0" ><span className="sr-only">Supprimer</span></Button>}
        <motion.div className="flex-1" animate={saved ? { scale: [1, 0.96, 1.02, 1] } : {}}>
          <Button className="w-full" onClick={submit} disabled={saved}>
            <AnimatePresence mode="wait" initial={false}>
              {saved ? (
                <motion.span key="ok" initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} className="flex items-center gap-2"><Icon name="CircleCheck" size={20} /> Enregistré</motion.span>
              ) : (
                <motion.span key="save" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{edit ? 'Enregistrer' : 'Ajouter'}{Number.isFinite(amount) && amount > 0 ? ` · ${fmt(amount)}` : ''}</motion.span>
              )}
            </AnimatePresence>
          </Button>
        </motion.div>
      </div>
    </div>
  )
}

export function useOpenEdit() {
  const open = useStore((s) => s.openAdd)
  return (t: Transaction) => open({ edit: t, kind: t.kind })
}

export const TxIcon = ({ t }: { t: Transaction }) => {
  const data = useStore((s) => s.data!)
  const c = data.categories.find((x) => x.id === t.categoryId)
  if (t.kind === 'transfer') return <CatIcon icon="ArrowLeftRight" color="var(--accent)" />
  return <CatIcon icon={c?.icon} color={c?.color} />
}

export function useTxLabel() {
  const data = useStore((s) => s.data!)
  return useMemo(() => {
    const cats = new Map(data.categories.map((c) => [c.id, c]))
    const accs = new Map(data.accounts.map((a) => [a.id, a]))
    // Dépenses partagées : ce qu'on te doit encore, par dépense
    const owed = new Map<string, { amount: number; people: number }>()
    for (const i of data.ious) {
      if (i.deleted || i.settledAt || !i.txId || i.direction !== 'owed_to_me') continue
      const o = owed.get(i.txId) ?? { amount: 0, people: 0 }
      owed.set(i.txId, { amount: o.amount + i.amount, people: o.people + 1 })
    }
    return (t: Transaction): { title: string; sub: string; owed?: { amount: number; people: number } } => {
      if (t.kind === 'transfer') return { title: t.description || `${accs.get(t.accountId)?.name ?? '?'} → ${accs.get(t.toAccountId ?? '')?.name ?? '?'}`, sub: t.goalId ? 'Épargne · ' + (data.goals.find((g) => g.id === t.goalId)?.name ?? '') : 'Transfert entre comptes' }
      const c = cats.get(t.categoryId ?? '')
      if (t.reimbursesTxId) return { title: t.description || 'Remboursement', sub: ['Remboursement', c?.name].filter(Boolean).join(' · ') }
      const due = t.kind === 'expense' ? owed.get(t.id) : undefined
      const sharedSub = due ? `${due.people} te doi${due.people > 1 ? 'vent' : 't'} ${fmt(due.amount)}` : t.shared ? 'Partagée · tout est remboursé' : null
      const fx = t.currency && t.originalAmount ? `${String(t.originalAmount).replace('.', ',')} ${t.currency}` : null
      return { title: t.description || t.subcategory || c?.name || 'Opération', sub: [c?.name, t.subcategory && t.description ? t.subcategory : null, t.recurringId ? 'Récurrent' : null, fx, sharedSub].filter(Boolean).join(' · '), owed: due }
    }
  }, [data.categories, data.accounts, data.goals, data.ious])
}
