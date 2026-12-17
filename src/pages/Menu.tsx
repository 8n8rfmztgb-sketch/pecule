import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { balancesSummary, monthOverview, subscriptions } from '../lib/finance'
import { generateInsights } from '../lib/coach'
import { Icon } from '../components/icons'
import { Badge, Card, CatIcon, Money, Page, SectionTitle, cx } from '../components/ui'

export default function Menu() {
  const data = useData()
  const nav = useNavigate()
  const sync = useStore((s) => s.sync)
  const email = useStore((s) => s.userEmail)
  const ov = monthOverview(data)
  const bal = balancesSummary(data)
  const subs = subscriptions(data)
  const alerts = generateInsights(data).filter((i) => i.severity === 'danger' || i.severity === 'warning').length
  const over = ov.statuses.filter((s) => s.state !== 'ok').length

  const items: Array<[string, string, string, string, React.ReactNode?]> = [
    ['Bot', 'Assistant', 'Ton argent ce mois-ci, en un coup d’œil', '/assistant', alerts ? <Badge tone="warn">{alerts}</Badge> : null],
    ['Sparkles', 'Coach', 'Conseils, questions, bilans', '/coach'],
    ['HandCoins', 'Remboursements', 'Qui te doit quoi, argent à récupérer', '/remboursements'],
    ['Star', 'Liste d’envies', 'Réfléchir avant d’acheter', '/envies'],
    ['FileText', 'Bilans', 'Semaine et mois', '/bilans'],
    ['Rocket', 'Mon avenir', 'Décisions, stress test, patrimoine, gains', '/avenir'],
    ['Gauge', 'Budgets', `${ov.statuses.length} budget(s) actifs`, '/budgets', over ? <Badge tone="warn">{over}</Badge> : null],
    ['ChartPie', 'Statistiques', 'Graphiques et analyses', '/stats'],
    ['HandCoins', 'Revenus', 'Allocations, salaire, revenus pro', '/revenus'],
    ['Repeat', 'Abonnements', `${subs.filter((s) => s.recurring.active).length} actifs`, '/abonnements'],
    ['CalendarDays', 'Calendrier financier', 'Revenus, prélèvements, échéances', '/calendrier'],
    ['Calculator', 'Simulateur', 'Achat, crédit, autonomie…', '/simulateur'],
    ['WalletCards', 'Comptes et patrimoine', '', '/comptes'],
    ['Trophy', 'Défis et récompenses', 'Journées sans dépense, badges', '/defis'],
    ['Stethoscope', 'Diagnostic', 'Synchro, sauvegardes, pointage, quota IA', '/diagnostic'],
    ['Bell', 'Notifications', 'Historique et réglages', '/notifications'],
    ['Settings', 'Réglages', 'Profil, thème, données, sécurité', '/reglages'],
  ]
  const colors = ['#f97362', '#7c80ff', '#38bdf8', '#34d399', '#60a5fa', '#2dd4bf', '#f472b6', '#fbbf24', '#a78bfa', '#38bdf8', '#fb923c', '#f87171', '#94a3b8']

  return (
    <Page title="Menu">
      <Card onClick={() => nav('/cloud')} className="flex items-center gap-3">
        <span className={cx('grid h-11 w-11 place-items-center rounded-full', email ? 'grad-accent text-white' : 'bg-surface-2 text-muted')}><Icon name={email ? 'User' : 'CloudOff'} size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15.5px] font-semibold">{data.settings.firstName || 'Mon espace'}</p>
          <p className="truncate text-[12.5px] text-muted">{email ? `${email} · ${sync === 'syncing' ? 'synchronisation…' : sync === 'conflict' ? 'données d’un autre compte' : sync === 'error' ? 'erreur de synchronisation' : sync === 'offline' ? 'hors ligne' : 'synchronisé'}` : 'Données sur cet appareil uniquement'}</p>
        </div>
        <Icon name="ChevronRight" size={18} className="text-faint" />
      </Card>
      <SectionTitle>Patrimoine net : <Money value={bal.netWorth} /></SectionTitle>
      <Card className="!py-1">
        {items.map(([icon, title, sub, to, badge], i) => (
          <div key={to} onClick={() => nav(to)} className={cx('press flex cursor-pointer items-center gap-3 py-2.5', i > 0 && 'border-t border-line')}>
            <CatIcon icon={icon} color={colors[i]} size={38} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium">{title}</p>
              {sub && <p className="truncate text-[12.5px] text-muted">{sub}</p>}
            </div>
            {badge}
            <Icon name="ChevronRight" size={17} className="text-faint" />
          </div>
        ))}
      </Card>
    </Page>
  )
}
