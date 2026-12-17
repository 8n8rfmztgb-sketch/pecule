import { motion } from 'framer-motion'
import { useLocation } from 'react-router-dom'
import { Icon } from './icons'
import { cx, haptic, spring } from './ui'

// Cinq espaces : chaque écran existant appartient à l'un d'eux (aucune adresse supprimée)
const TABS = [
  { to: '/', icon: 'House', label: 'Accueil' },
  { to: '/transactions', icon: 'ArrowLeftRight', label: 'Dépenses' },
  { to: '+', icon: 'Plus', label: 'Ajouter' },
  { to: '/epargne', icon: 'PiggyBank', label: 'Épargne' },
  { to: '/avenir', icon: 'Rocket', label: 'Avenir' },
  { to: '/coach', icon: 'Sparkles', label: 'Coach' },
]

export const SPACES: Record<string, string[]> = {
  '/transactions': ['/transactions', '/budgets', '/abonnements', '/calendrier', '/remboursements', '/revenus', '/import'],
  '/epargne': ['/epargne', '/comptes', '/defis'],
  '/avenir': ['/avenir', '/simulateur', '/envies'],
  '/coach': ['/coach', '/assistant', '/bilans', '/stats', '/bilan-annee'],
}
const spaceOf = (path: string) => Object.keys(SPACES).find((k) => SPACES[k].includes(path)) ?? '/'

export function BottomNav({ onAdd, onNavigate }: { onAdd: () => void; onNavigate: (p: string) => void }) {
  const { pathname } = useLocation()
  const active = spaceOf(pathname)
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),10px)]">
      <div className="glass nav-solid mx-auto flex max-w-md items-center justify-between rounded-[26px] px-2 py-1.5">
        {TABS.map((t) =>
          t.to === '+' ? (
            <motion.button
              key="add"
              aria-label="Ajouter une opération"
              whileTap={{ scale: 0.9 }}
              onClick={() => { haptic(12); onAdd() }}
              className="grad-accent relative -my-4 grid h-[56px] w-[56px] place-items-center rounded-[20px] text-white shadow-[0_12px_28px_-8px_var(--accent)]"
            >
              <Icon name="Plus" size={28} strokeWidth={2.4} />
            </motion.button>
          ) : (
            <button
              key={t.to}
              onClick={() => { haptic(5); onNavigate(t.to) }}
              className="relative flex w-[54px] flex-col items-center gap-0.5 py-1.5"
              aria-current={active === t.to ? 'page' : undefined}
            >
              {active === t.to && <motion.span layoutId="nav-pill" transition={spring} className="absolute inset-0 rounded-[18px] bg-surface-2" />}
              <Icon name={t.icon} size={22} className={cx('relative transition-colors', active === t.to ? 'text-accent' : 'text-muted')} strokeWidth={active === t.to ? 2.3 : 1.9} />
              <span className={cx('relative text-[10px] font-semibold', active === t.to ? 'text-ink' : 'text-muted')}>{t.label}</span>
            </button>
          ),
        )}
      </div>
    </nav>
  )
}
