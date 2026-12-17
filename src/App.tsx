import { runDailyBackup } from './lib/backups'
import { cleanupReceipts, retryPendingUploads } from './lib/receipts'
import { AnimatePresence, motion } from 'framer-motion'
import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from './lib/store'
import { onSyncSuccess, startSync } from './lib/sync'
import { supabase } from './lib/supabase'
import { startLocalAlerts } from './lib/push'
import { BottomNav } from './components/BottomNav'
import { AddTransactionSheet } from './components/AddTransaction'
import { Toasts, Celebration } from './components/Overlays'
import { LockScreen } from './components/LockScreen'
import { AssistantOrb } from './components/AssistantOrb'
import { milestoneMeaning, milestoneReached } from './lib/extras'
import { fmt } from './lib/utils'
import { Skeleton } from './components/ui'
import Dashboard from './pages/Dashboard'
import Onboarding from './pages/Onboarding'

const Transactions = lazy(() => import('./pages/Transactions'))
const Budgets = lazy(() => import('./pages/Budgets'))
const Goals = lazy(() => import('./pages/Goals'))
const Coach = lazy(() => import('./pages/Coach'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Ious = lazy(() => import('./pages/Ious'))
const Wishes = lazy(() => import('./pages/Wishes'))
const Reports = lazy(() => import('./pages/Reports'))
const Future = lazy(() => import('./pages/Future'))
const Diagnostic = lazy(() => import('./pages/Diagnostic'))
const YearWrapped = lazy(() => import('./pages/YearWrapped'))
const Stats = lazy(() => import('./pages/Stats'))
const Subscriptions = lazy(() => import('./pages/Subscriptions'))
const CalendarPage = lazy(() => import('./pages/CalendarPage'))
const Simulator = lazy(() => import('./pages/Simulator'))
const Accounts = lazy(() => import('./pages/Accounts'))
const Income = lazy(() => import('./pages/Income'))
const Challenges = lazy(() => import('./pages/Challenges'))
const Notifications = lazy(() => import('./pages/Notifications'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const Menu = lazy(() => import('./pages/Menu'))
const Categories = lazy(() => import('./pages/Categories'))
const CloudAccount = lazy(() => import('./pages/CloudAccount'))
const ImportCsv = lazy(() => import('./pages/ImportCsv'))

function Loading() {
  return (
    <div className="safe-top mx-auto max-w-xl space-y-3 px-4 pt-6">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  )
}

export default function App() {
  const { loaded, data, init, locked } = useStore()
  const location = useLocation()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const openAdd = useStore((s) => s.openAdd)

  useEffect(() => { void init() }, [init])
  useEffect(() => {
    if (!data?.settings.onboarded) return
    startSync()
    startLocalAlerts()
    // Sauvegarde du jour et nettoyage des photos : avec un compte, seulement après une synchronisation réussie
    // (l'appareil est alors complet) ; en mode local, 10 secondes après l'ouverture.
    const offOk = onSyncSuccess((d, userId) => { void retryPendingUploads(); void runDailyBackup(d); void cleanupReceipts(d, { userId, synced: true }) })
    const cleanup = setTimeout(async () => {
      const d = useStore.getState().data
      if (!d) return
      const session = supabase ? (await supabase.auth.getSession()).data.session : null
      if (session) return // la synchronisation s'en charge
      void runDailyBackup(d); void cleanupReceipts(d, { userId: null, synced: false })
    }, 10000)
    const onVis = () => { if (document.visibilityState === 'visible') useStore.getState().runAutoPost() }
    document.addEventListener('visibilitychange', onVis)
    return () => { clearTimeout(cleanup); offOk(); document.removeEventListener('visibilitychange', onVis) }
  }, [data?.settings.onboarded])

  // Paliers d'épargne fêtés par la mascotte
  useEffect(() => {
    if (!data?.settings.onboarded) return
    const m = milestoneReached(data)
    const st = useStore.getState()
    if (m.init) { st.updateSettings({ milestonesSeen: m.init }); return }
    if (m.fresh) {
      st.updateSettings({ milestonesSeen: [...(data.settings.milestonesSeen ?? []), m.fresh] })
      st.setCelebrate({ title: `${fmt(m.fresh, { decimals: false })} épargnés !`, subtitle: `Nouveau palier franchi. ${milestoneMeaning(data, m.fresh)}` })
    }
  }, [data?.accounts, data?.transactions])

  // Thème et couleur d'accent
  useEffect(() => {
    if (!data) return
    const apply = () => {
      const t = data.settings.theme
      const st = data.settings.style ?? 'aurore'
      const dark = st === 'emeraude' ? true : st !== 'aurore' ? false : t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.dataset.accent = data.settings.accent
      document.documentElement.dataset.style = st
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a0b10' : '#f3f4f8')
    }
    apply()
    const mq = matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener?.('change', apply)
    return () => mq.removeEventListener?.('change', apply)
  }, [data?.settings.theme, data?.settings.accent, data?.settings.style])

  // Raccourci : #/?ajout=depense (icône de l'écran d'accueil, notifications)
  useEffect(() => {
    const a = params.get('ajout')
    if (a && data?.settings.onboarded) {
      openAdd({ kind: a === 'revenu' ? 'income' : 'expense' })
      params.delete('ajout')
      setParams(params, { replace: true })
    }
  }, [params, data?.settings.onboarded])

  if (!loaded) return <Loading />
  if (!data || !data.settings.onboarded) return <Onboarding />
  if (locked) return <LockScreen />

  return (
    <>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="min-h-full"
        >
          <Suspense fallback={<Loading />}>
            <Routes location={location}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/transactions" element={<Transactions />} />
              <Route path="/budgets" element={<Budgets />} />
              <Route path="/epargne" element={<Goals />} />
              <Route path="/coach" element={<Coach />} />
              <Route path="/assistant" element={<Assistant />} />
              <Route path="/remboursements" element={<Ious />} />
              <Route path="/envies" element={<Wishes />} />
              <Route path="/bilans" element={<Reports />} />
              <Route path="/avenir" element={<Future />} />
              <Route path="/diagnostic" element={<Diagnostic />} />
              <Route path="/bilan-annee" element={<YearWrapped />} />
              <Route path="/stats" element={<Stats />} />
              <Route path="/abonnements" element={<Subscriptions />} />
              <Route path="/calendrier" element={<CalendarPage />} />
              <Route path="/simulateur" element={<Simulator />} />
              <Route path="/comptes" element={<Accounts />} />
              <Route path="/import" element={<ImportCsv />} />
              <Route path="/revenus" element={<Income />} />
              <Route path="/defis" element={<Challenges />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/reglages" element={<SettingsPage />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/cloud" element={<CloudAccount />} />
              <Route path="/plus" element={<Menu />} />
              <Route path="*" element={<Dashboard />} />
            </Routes>
          </Suspense>
        </motion.main>
      </AnimatePresence>
      <AssistantOrb />
      <BottomNav onAdd={() => openAdd({ kind: 'expense' })} onNavigate={(p) => nav(p)} />
      <AddTransactionSheet />
      <Toasts />
      <Celebration />
    </>
  )
}
