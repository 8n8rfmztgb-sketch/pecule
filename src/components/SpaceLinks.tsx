import { useLocation, useNavigate } from 'react-router-dom'
import { Icon } from './icons'
import { cx, haptic } from './ui'

// Raccourcis vers les écrans d'un même espace, en haut de chaque espace
const LINKS: Record<string, Array<[string, string, string]>> = {
  depenses: [['/transactions', 'ArrowLeftRight', 'Opérations'], ['/budgets', 'Gauge', 'Budgets'], ['/abonnements', 'Repeat', 'Abonnements'], ['/calendrier', 'CalendarDays', 'Calendrier'], ['/remboursements', 'HandCoins', 'Remboursements'], ['/revenus', 'Wallet', 'Revenus']],
  epargne: [['/epargne', 'Target', 'Objectifs et coffres'], ['/comptes', 'WalletCards', 'Comptes et patrimoine'], ['/defis', 'Trophy', 'Défis']],
  avenir: [['/avenir', 'Rocket', 'Décider'], ['/envies', 'Star', 'Liste d’envies'], ['/simulateur', 'Calculator', 'Simulateur']],
  coach: [['/coach', 'Sparkles', 'Questions'], ['/assistant', 'Bot', 'Assistant'], ['/bilans', 'FileText', 'Bilans'], ['/stats', 'ChartPie', 'Statistiques'], ['/bilan-annee', 'PartyPopper', 'Mon année']],
}

export function SpaceLinks({ space }: { space: keyof typeof LINKS }) {
  const nav = useNavigate()
  const { pathname } = useLocation()
  return (
    <nav aria-label="Écrans de cet espace" className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
      {LINKS[space].map(([to, icon, label]) => (
        <button key={to} onClick={() => { haptic(5); nav(to) }} aria-current={pathname === to ? 'page' : undefined}
          className={cx('press flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[12.5px] font-semibold ring-1', pathname === to ? 'bg-accent/15 text-accent ring-accent/40' : 'bg-surface-2 text-muted ring-line')}>
          <Icon name={icon} size={14} />{label}
        </button>
      ))}
    </nav>
  )
}
