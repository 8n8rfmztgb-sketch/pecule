// Liste à cocher des produits d'épargne : coché = ajouté à ton épargne, décoché = retiré.
import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { useData, useStore } from '../lib/store'
import type { Account } from '../lib/types'
import { accountBalance, alive } from '../lib/finance'
import { FAMILIES, SAVINGS_PRODUCTS, type SavingsProduct } from '../lib/catalog'
import { parseAmount, round2, today } from '../lib/utils'
import { Icon } from './icons'
import { Badge, CatIcon, Money, Sheet, cx, haptic, useConfirm } from './ui'

export function productAccount(accounts: Account[], p: SavingsProduct) {
  return accounts.find((a) => !a.deleted && (a.productId === p.id || (!a.productId && ((p.id === 'livret_a' && a.type === 'livret_a') || (p.id === 'lep' && a.type === 'lep')))))
}

export function SavingsProductsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const { upsert, remove, toast } = useStore.getState()
  const [confirm, node] = useConfirm()
  const [info, setInfo] = useState<string | null>(null)
  const families = Object.keys(FAMILIES) as SavingsProduct['family'][]

  const toggle = async (p: SavingsProduct) => {
    const acc = productAccount(data.accounts, p)
    haptic(8)
    if (!acc || acc.archived) {
      if (acc?.archived) upsert('accounts', { ...acc, archived: false })
      else upsert('accounts', { name: p.name, type: p.type, productId: p.id, initialBalance: 0, balanceDate: today(), balanceSetAt: new Date().toISOString(), color: p.color, includeInNetWorth: true } as any)
      toast(`${p.name} ajouté à ton épargne`)
      return
    }
    const bal = accountBalance(data, acc)
    const used = data.transactions.some((t) => !t.deleted && (t.accountId === acc.id || t.toAccountId === acc.id))
    const goals = alive(data.goals).filter((g) => g.accountId === acc.id)
    if (bal !== 0 || used || goals.length) {
      if (!(await confirm({ title: `Retirer ${p.name} ?`, text: `Il contient ${bal.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}${goals.length ? ` et sert à ${goals.length} objectif(s)` : ''}. Il sera archivé (historique conservé) et ne comptera plus dans ton épargne.`, confirm: 'Retirer', danger: true }))) return
      upsert('accounts', { ...acc, archived: true })
    } else remove('accounts', acc.id)
    toast(`${p.name} retiré`)
  }

  return (
    <Sheet open={open} onClose={onClose} title="Mes produits d’épargne" full>
      {node}
      <p className="pb-2 text-[13px] text-muted">Coche ce que tu possèdes : il s’ajoute à ton épargne, à ton patrimoine et aux conseils de l’assistant. Décoche pour le retirer.</p>
      <div className="space-y-5 pb-6">
        {families.map((f) => (
          <div key={f}>
            <p className="mb-2 px-1 text-[12.5px] font-semibold text-muted">{FAMILIES[f]}</p>
            <div className="glass divide-y divide-[var(--line)] overflow-hidden rounded-[20px]">
              {SAVINGS_PRODUCTS.filter((p) => p.family === f).map((p) => {
                const acc = productAccount(data.accounts, p)
                const on = Boolean(acc && !acc.archived)
                return (
                  <div key={p.id}>
                    <div className="flex items-center gap-3 px-3.5 py-3">
                      <button type="button" role="checkbox" aria-checked={on} aria-label={p.name} onClick={() => toggle(p)}
                        className={cx('grid h-7 w-7 shrink-0 place-items-center rounded-lg ring-2 transition', on ? 'grad-accent text-white ring-transparent' : 'ring-line')}>
                        <AnimatePresence>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Icon name="Check" size={16} strokeWidth={3} /></motion.span>}</AnimatePresence>
                      </button>
                      <CatIcon icon={p.icon} color={p.color} size={34} />
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setInfo(info === p.id ? null : p.id)}>
                        <p className="text-[14.5px] font-semibold">{p.name}</p>
                        <p className="truncate text-[12px] text-muted">{p.liquidity}</p>
                      </button>
                      <Badge tone={p.risk === 'aucun' ? 'good' : p.risk === 'faible' ? 'warn' : 'bad'}>{p.risk === 'aucun' ? 'Sans risque' : `Risque ${p.risk}`}</Badge>
                    </div>
                    <AnimatePresence>
                      {(info === p.id || on) && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <div className="space-y-2 px-3.5 pb-3 pl-[62px]">
                            {info === p.id && <p className="text-[12.5px] leading-relaxed text-muted">{p.note}</p>}
                            {on && acc && <BalanceRow acc={acc} />}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
        <p className="px-1 text-[12px] leading-relaxed text-faint">Les taux et plafonds changent : renseigne-les dans Comptes (vérifiables sur service-public.fr). Les produits « long terme » ne comptent pas dans ton épargne de précaution.</p>
      </div>
    </Sheet>
  )
}

function BalanceRow({ acc }: { acc: Account }) {
  const data = useData()
  const upsert = useStore((s) => s.upsert)
  const current = accountBalance(data, acc)
  const [v, setV] = useState(current ? String(current).replace('.', ',') : '')
  const save = () => {
    const n = parseAmount(v || '0')
    if (!Number.isFinite(n) || round2(n) === current) return
    upsert('accounts', { ...acc, initialBalance: round2(n), balanceDate: today(), balanceSetAt: new Date().toISOString() })
  }
  return (
    <label className="flex items-center gap-2 text-[12.5px] text-muted">
      Solde actuel
      <span className="relative flex-1">
        <input className="field num !py-1.5 pr-7 text-[14px]" inputMode="decimal" placeholder="0" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9.,]/g, ''))} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <span className="absolute right-3 top-1/2 -translate-y-1/2">€</span>
      </span>
    </label>
  )
}

/** Résumé des produits cochés (onglet Épargne) */
export function SavingsProductsStrip({ onEdit }: { onEdit: () => void }) {
  const data = useData()
  const accs = alive(data.accounts).filter((a) => !a.archived && (a.type === 'livret_a' || a.type === 'lep' || a.type === 'livret' || a.type === 'placement' || a.productId))
  return (
    <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
      {accs.map((a) => (
        <div key={a.id} className="glass min-w-[132px] shrink-0 rounded-2xl p-3">
          <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: a.color }} /><p className="truncate text-[12.5px] font-semibold">{a.name}</p></div>
          <Money value={accountBalance(data, a)} className="mt-1 block text-[17px] font-bold" />
        </div>
      ))}
      <button onClick={onEdit} className="press glass grid min-w-[132px] shrink-0 place-items-center rounded-2xl p-3 text-center text-[12.5px] font-semibold text-accent">
        <span><Icon name="Plus" size={18} className="mx-auto mb-1" />Gérer mes produits</span>
      </button>
    </div>
  )
}
