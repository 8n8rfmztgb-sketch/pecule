// Carte « Bien démarrer » : guide un nouvel utilisateur dont l'espace démarre à zéro.
import { motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { alive, isSavings } from '../lib/finance'
import { Icon } from './icons'
import { Progress, cx } from './ui'

export function GettingStarted() {
  const data = useData()
  const nav = useNavigate()
  const { updateSettings, openAdd } = useStore.getState()
  if (data.settings.setupDismissed) return null
  const steps = [
    { done: alive(data.recurrings).some((r) => r.kind === 'income'), label: 'Ajouter tes revenus', icon: 'HandCoins', go: () => nav('/revenus') },
    { done: alive(data.recurrings).some((r) => r.kind === 'expense'), label: 'Ajouter tes charges fixes', icon: 'Repeat', go: () => nav('/abonnements') },
    { done: alive(data.budgets).length > 0, label: 'Créer un budget', icon: 'Gauge', go: () => nav('/budgets') },
    { done: alive(data.goals).length > 0, label: 'Fixer un objectif d’épargne', icon: 'Target', go: () => nav('/epargne') },
    { done: alive(data.accounts).some((a) => isSavings(a)), label: 'Cocher tes produits d’épargne', icon: 'PiggyBank', go: () => nav('/epargne') },
    { done: alive(data.transactions).some((t) => !t.recurringId), label: 'Noter ta première dépense', icon: 'Plus', go: () => openAdd({ kind: 'expense' }) },
  ]
  const n = steps.filter((s) => s.done).length
  if (n === steps.length) return null
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="glass mt-3 rounded-[22px] p-4">
      <div className="flex items-center justify-between">
        <p className="text-[15px] font-bold">Bien démarrer</p>
        <button onClick={() => updateSettings({ setupDismissed: true })} className="text-[12.5px] text-faint">Masquer</button>
      </div>
      <p className="mt-0.5 text-[12.5px] text-muted">{n} sur {steps.length} · plus ton espace est complet, plus les prévisions sont justes.</p>
      <Progress className="mt-2.5" value={n / steps.length} height={6} />
      <div className="mt-3 space-y-1">
        {steps.map((s) => (
          <button key={s.label} onClick={s.go} disabled={s.done} className={cx('press flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left', s.done && 'opacity-55')}>
            <span className={cx('grid h-7 w-7 place-items-center rounded-full', s.done ? 'bg-good text-white' : 'bg-surface-2 text-accent')}><Icon name={s.done ? 'Check' : s.icon} size={15} /></span>
            <span className={cx('flex-1 text-[14px] font-medium', s.done && 'line-through')}>{s.label}</span>
            {!s.done && <Icon name="ChevronRight" size={16} className="text-faint" />}
          </button>
        ))}
      </div>
    </motion.div>
  )
}
