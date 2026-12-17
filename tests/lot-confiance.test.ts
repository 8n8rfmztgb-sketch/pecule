import { describe, expect, it } from 'vitest'
import { buildInitialData as buildStart } from '../src/lib/defaults'
import { cashUntilNextIncome, reliability, todayAllowance } from '../src/lib/copilot'
import { pendingOccurrences } from '../src/lib/finance'
import { inspectBackup, mergeData } from '../src/lib/merge'
import { buildRestored } from '../src/lib/backups'
import { addDays, nowIso, today, uid } from '../src/lib/utils'
import type { AppData, Recurring, Transaction } from '../src/lib/types'

const t0 = nowIso()
const ref = today()
function base(balance: number): AppData {
  const d = buildStart() as AppData
  d.settings.onboarded = true
  d.accounts = [{ id: 'cc', createdAt: t0, updatedAt: t0, name: 'Compte courant', type: 'courant', initialBalance: balance, balanceDate: addDays(ref, -1), color: '#000', includeInNetWorth: true } as any]
  d.transactions = []; d.recurrings = []; d.goals = []; d.budgets = []
  return d
}
const income = (d: AppData, date: string, amount: number): Recurring => {
  const r = { id: uid(), createdAt: t0, updatedAt: t0, name: 'Allocation', kind: 'income', amount, frequency: 'monthly', startDate: date, accountId: 'cc', active: true } as Recurring
  d.recurrings.push(r); return r
}

describe('disponible réel (lot B)', () => {
  it('0 € en banque avant un revenu de 900 € : rien à dépenser, même si le budget du mois est positif', () => {
    const d = base(0)
    income(d, addDays(ref, 5), 900)
    const a = todayAllowance(d, ref)
    expect(a.allowance).toBe(0)
    expect(a.limitedBy).toBe('cash')
  })
  it('1 000 € entièrement réservés dans un coffre : disponible nul', () => {
    const d = base(1000)
    d.goals.push({ id: 'g', createdAt: t0, updatedAt: t0, name: 'Vacances', target: 2000, initialAmount: 1000, vault: true } as any)
    const c = cashUntilNextIncome(d, ref)
    expect(c.reserved).toBe(1000)
    expect(c.cash).toBe(0)
    expect(todayAllowance(d, ref).allowance).toBe(0)
  })
  it('les prélèvements à payer avant le prochain revenu sont retirés de la trésorerie', () => {
    const d = base(500)
    income(d, addDays(ref, 10), 900)
    d.recurrings.push({ id: 'free', createdAt: t0, updatedAt: t0, name: 'Free', kind: 'expense', amount: 20, frequency: 'monthly', startDate: addDays(ref, 3), accountId: 'cc', active: true } as Recurring)
    const c = cashUntilNextIncome(d, ref)
    expect(c.bills).toBe(20)
    expect(c.cash).toBe(480)
    expect(c.days).toBe(10)
  })
})

describe('échéance ignorée (lot B)', () => {
  it('une échéance ignorée n’est plus attendue', () => {
    const d = base(100)
    const r = income(d, addDays(ref, 2), 50)
    r.skipped = [addDays(ref, 2)]
    expect(pendingOccurrences(d, ref, addDays(ref, 5), ref).some((p) => p.recurring.id === r.id)).toBe(false)
  })
})

describe('fiabilité par compte (lot B)', () => {
  it('un compte pointé aujourd’hui ne cache pas un compte jamais pointé', () => {
    const d = base(100)
    d.accounts[0].reconciledAt = t0
    d.accounts.push({ ...d.accounts[0], id: 'cc2', name: 'Revolut', reconciledAt: undefined, balanceSetAt: undefined } as any)
    const rel = reliability(d, ref)
    expect(rel.reasons[0].ok).toBe(false)
    expect(rel.reasons[0].text).toContain('Revolut')
  })
})

describe('sauvegardes et synchronisation (lot A)', () => {
  it('refuse une date impossible et un identifiant en double', () => {
    const d = base(0)
    const tx = { id: 'a', createdAt: t0, updatedAt: t0, kind: 'expense', amount: 5, date: '2026-02-30', accountId: 'cc' } as Transaction
    expect(inspectBackup({ ...d, transactions: [tx] }).ok).toBe(false)
    expect(inspectBackup({ ...d, transactions: [{ ...tx, date: '2026-02-28' }, { ...tx, date: '2026-02-28' }] }).ok).toBe(false)
    const ok = inspectBackup({ ...d, transactions: [{ ...tx, date: '2026-02-28' }] })
    expect(ok.ok).toBe(true)
    expect(ok.summary.transactions).toBe(1)
  })
  it('refuse un montant non fini et un fichier qui n’est pas une sauvegarde', () => {
    const d = base(0)
    expect(inspectBackup({ ...d, transactions: [{ id: 'x', kind: 'expense', amount: Infinity, date: '2026-01-01', accountId: 'cc' }] }).ok).toBe(false)
    expect(inspectBackup([1, 2]).ok).toBe(false)
  })
  it('une restauration ne mélange jamais deux comptes', () => {
    const a = { ...base(0), ownerId: 'compte-A' }
    const b = { ...base(0), ownerId: 'compte-B' }
    expect(() => buildRestored(a, b)).toThrow()
    expect(buildRestored(a, { ...b, ownerId: undefined }).ownerId).toBe('compte-A')
  })
  it('une saisie faite pendant l’envoi survit à la fin de la synchronisation', () => {
    const atStart = base(0)
    const fromServer = { ...atStart, transactions: [] }
    const merged = mergeData(atStart, fromServer)
    // pendant l'attente réseau, une dépense est ajoutée sur l'appareil
    const now = { ...atStart, transactions: [{ id: 'pendant', createdAt: t0, updatedAt: t0, kind: 'expense', amount: 3.5, date: ref, accountId: 'cc' } as Transaction] }
    const final = mergeData(now, merged)
    expect(final.transactions.some((t) => t.id === 'pendant')).toBe(true)
  })
})

import { parseExpress } from '../src/lib/express'
import { buildExampleData } from '../src/lib/defaults'
describe('saisie express', () => {
  const cats = buildExampleData().categories
  it('café 3,50 hier', () => {
    const e = parseExpress('café 3,50 hier', cats, '2026-12-17')
    expect(e.amount).toBe(3.5); expect(e.date).toBe('2026-12-16'); expect(e.label).toBe('Café'); expect(e.kind).toBe('expense')
  })
  it('+900 salaire le 3', () => {
    const e = parseExpress('+900 salaire le 3', cats, '2026-12-17')
    expect(e.amount).toBe(900); expect(e.kind).toBe('income'); expect(e.date).toBe('2026-12-03')
  })
  it('un jour du mois pas encore arrivé désigne le mois précédent ; une date impossible est ignorée', () => {
    expect(parseExpress('resto 20 le 25', cats, '2026-12-17').date).toBe('2026-11-25')
    expect(parseExpress('resto 20 le 31/02', cats, '2026-12-17').date).toBe('2026-12-17')
  })
  it('lundi = le dernier lundi passé', () => {
    expect(parseExpress('essence 60 lundi', cats, '2026-12-17').date).toBe('2026-12-14')
  })
})

import { decryptExport, encryptExport, isEncryptedExport } from '../src/lib/vault-file'
describe('export protégé', () => {
  it('se relit avec le bon mot de passe, et pas avec un autre', async () => {
    const f = JSON.parse(await encryptExport(JSON.stringify({ a: 1 }), 'secret-123'))
    expect(isEncryptedExport(f)).toBe(true)
    expect((await decryptExport(f, 'secret-123')).a).toBe(1)
    await expect(decryptExport(f, 'mauvais')).rejects.toThrow('Mot de passe incorrect')
  })
})
