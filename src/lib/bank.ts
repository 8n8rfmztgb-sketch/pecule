// Architecture prévue pour une future connexion bancaire (agrégateur agréé DSP2).
// AUCUN fournisseur n'est intégré à ce jour : l'interface existe pour faciliter
// une intégration ultérieure, sans jamais laisser croire qu'elle fonctionne.
//
// Principe de sécurité retenu :
//  - l'application ne manipule jamais d'identifiants bancaires ;
//  - le consentement se fait sur la page de l'agrégateur (redirection) ;
//  - les jetons d'accès sont stockés uniquement côté serveur (fonction Netlify + Supabase, table protégée) ;
//  - les opérations récupérées passent par le même pipeline que l'import CSV
//    (catégorisation + détection des doublons par empreinte).

import type { Transaction } from './types'

export type ProviderStatus = 'not_configured' | 'available' | 'connected' | 'error'

export interface BankProvider {
  id: string
  name: string
  status: ProviderStatus
  /** Démarre le parcours de consentement (redirection vers l'agrégateur) */
  connect(): Promise<{ redirectUrl: string }>
  /** Récupère les opérations depuis une date, via une fonction serveur */
  fetchTransactions(accountId: string, since: string): Promise<Array<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>>
  disconnect(): Promise<void>
}

const notConfigured = (id: string, name: string): BankProvider => ({
  id,
  name,
  status: 'not_configured',
  connect: async () => { throw new Error(`${name} n'est pas configuré.`) },
  fetchTransactions: async () => { throw new Error(`${name} n'est pas configuré.`) },
  disconnect: async () => {},
})

export const BANK_PROVIDERS: BankProvider[] = [
  notConfigured('gocardless', 'GoCardless Bank Account Data'),
  notConfigured('powens', 'Powens'),
  notConfigured('bridge', 'Bridge'),
]
