import { AnimatePresence, motion } from 'framer-motion'
import { useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { cloudConfigured } from '../lib/supabase'
import { migrate, validateBackup } from '../lib/merge'
import { pullRemote } from '../lib/sync'
import { fmt, parseAmount, round2 } from '../lib/utils'
import { Icon } from '../components/icons'
import { Button, Field, Range, Segmented, SignedAmountInput, cx } from '../components/ui'
import { AuthForm } from './CloudAccount'

const STEPS = ['Bienvenue', 'Profil', 'Revenus', 'Comptes', 'Prêt']

export default function Onboarding() {
  const onboard = useStore((s) => s.onboard)
  const replaceData = useStore((s) => s.replaceData)
  const toast = useStore((s) => s.toast)
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [mode, setMode] = useState<'new' | 'login'>('new')
  const [f, setF] = useState({
    firstName: '', age: '', living: 'autre' as 'parents' | 'locataire' | 'proprietaire' | 'autre',
    incomeType: 'salaire' as 'salaire' | 'chomage' | 'aides' | 'pro' | 'none', income: '', incomeDay: '1', incomeEnd: '',
    checking: '', livretA: '', cash: '',
  })
  const fileRef = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n) }
  const num = (s: string) => { const v = parseAmount(s || '0'); return Number.isFinite(v) ? v : 0 }

  const finish = () => {
    const income = f.incomeType === 'none' ? 0 : num(f.income)
    onboard(
      { firstName: f.firstName.trim(), checking: num(f.checking), livretA: num(f.livretA), cash: num(f.cash), incomeType: f.incomeType === 'none' ? undefined : f.incomeType, incomeAmount: income, incomeDay: Number(f.incomeDay) || 1, incomeEnd: f.incomeType === 'chomage' ? f.incomeEnd || undefined : undefined },
      { firstName: f.firstName.trim(), age: Number(f.age) || undefined, livingSituation: f.living },
    )
  }

  const restoreFile = async (file?: File) => {
    if (!file) return
    try {
      const obj = JSON.parse(await file.text())
      const d = obj?.data && validateBackup(obj.data) ? obj.data : obj
      if (!validateBackup(d)) throw new Error()
      replaceData(migrate({ ...d, settings: { ...d.settings, onboarded: true } }))
      toast('Sauvegarde restaurée')
    } catch {
      toast('Fichier de sauvegarde invalide', 'error')
    }
  }

  const afterLogin = async () => {
    const remote = await pullRemote()
    if (remote && validateBackup(remote)) {
      replaceData(migrate({ ...remote, settings: { ...remote.settings, onboarded: true } }), true)
      toast('Données synchronisées')
    } else {
      toast('Compte connecté. Configurons ton espace.', 'info')
      setMode('new'); go(1)
    }
  }


  return (
    <div className="safe-top safe-bottom mx-auto flex min-h-full max-w-xl flex-col px-5">
      {step > 0 && (
        <div className="flex items-center gap-3 py-3">
          <button aria-label="Retour" onClick={() => go(step - 1)} className="press glass grid h-9 w-9 place-items-center rounded-full"><Icon name="ChevronLeft" size={20} /></button>
          <div className="flex flex-1 gap-1.5">
            {STEPS.slice(1).map((_, i) => (
              <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                <motion.div className="grad-accent h-full" initial={false} animate={{ width: i < step ? '100%' : '0%' }} transition={{ duration: 0.4 }} />
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait" custom={dir}>
        <motion.div key={step + mode} custom={dir} initial={{ opacity: 0, x: dir * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -dir * 40 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }} className="flex flex-1 flex-col">
          {step === 0 && mode === 'new' && (
            <div className="flex flex-1 flex-col justify-between pb-6 pt-10">
              <div>
                <motion.div initial={{ scale: 0.6, rotate: -10, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 14 }}
                  className="mb-8 h-24 w-24 overflow-hidden rounded-[30px] shadow-2xl ring-1 ring-line">
                  <img src="./icons/icon-512.png" alt="" className="h-full w-full" />
                </motion.div>
                <h1 className="text-[40px] font-bold leading-[1.05] tracking-tight">Ton argent,<br /><span className="text-grad">enfin limpide.</span></h1>
                <p className="mt-4 max-w-sm text-[16px] leading-relaxed text-muted">Budget, épargne, objectifs et un coach qui analyse tes vraies données. Privé, gratuit, et pensé pour ton iPhone.</p>
                <div className="mt-8 space-y-3">
                  {[
                    ['Sparkles', 'Coach financier personnalisé'],
                    ['Target', 'Objectifs : sécurité, voyage, voiture…'],
                    ['BellRing', 'Alertes avant chaque prélèvement'],
                    ['ShieldCheck', 'Données privées, chiffrées en transit'],
                  ].map(([i, t], k) => (
                    <motion.div key={t} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + k * 0.08 }} className="flex items-center gap-3 text-[15px]">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent/15 text-accent"><Icon name={i} size={18} /></span>{t}
                    </motion.div>
                  ))}
                </div>
              </div>
              <div className="space-y-2.5 pt-8">
                <Button className="w-full" onClick={() => go(1)}>Commencer</Button>
                {cloudConfigured && <Button variant="secondary" className="w-full" icon="LogIn" onClick={() => setMode('login')}>J’ai déjà un compte</Button>}
                <button onClick={() => fileRef.current?.click()} className="w-full py-2 text-[13.5px] font-medium text-muted">Restaurer une sauvegarde</button>
                <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => restoreFile(e.target.files?.[0])} />
              </div>
            </div>
          )}

          {step === 0 && mode === 'login' && (
            <div className="pt-10">
              <button onClick={() => setMode('new')} className="mb-6 flex items-center gap-1 text-[14px] text-muted"><Icon name="ChevronLeft" size={18} />Retour</button>
              <h1 className="mb-2 text-[28px] font-bold tracking-tight">Connexion</h1>
              <p className="mb-6 text-[14px] text-muted">Retrouve tes données synchronisées sur tous tes appareils.</p>
              <AuthForm onSuccess={afterLogin} />
            </div>
          )}

          {step === 1 && (
            <StepShell title="Faisons connaissance" text="Ces informations personnalisent les conseils. Tout est facultatif." onNext={() => go(2)}>
              <Field label="Prénom"><input className="field" autoComplete="given-name" placeholder="Ton prénom" value={f.firstName} onChange={(e) => set('firstName', e.target.value)} /></Field>
              <Field label="Âge (facultatif)"><input className="field" inputMode="numeric" value={f.age} onChange={(e) => set('age', e.target.value.replace(/\D/g, '').slice(0, 2))} /></Field>
              <Field label="Logement">
                <div className="grid grid-cols-2 gap-2">
                  {([['parents', 'Chez mes parents'], ['locataire', 'Locataire'], ['proprietaire', 'Propriétaire'], ['autre', 'Autre']] as const).map(([v, l]) => (
                    <button key={v} type="button" onClick={() => set('living', v)} className={cx('press rounded-2xl px-3 py-3 text-[14px] font-semibold ring-1', f.living === v ? 'grad-accent text-white ring-transparent' : 'bg-surface-2 ring-line')}>{l}</button>
                  ))}
                </div>
              </Field>
            </StepShell>
          )}

          {step === 2 && (
            <StepShell title="Tes revenus" text="Ton revenu principal du mois. Tu pourras en ajouter d’autres ensuite." onNext={() => go(3)}>
              <Field label="Type de revenu">
                <div className="grid grid-cols-2 gap-2">
                  {([['salaire', 'Salaire'], ['chomage', 'Allocation chômage'], ['aides', 'Aides (CAF…)'], ['pro', 'Indépendant'], ['none', 'Aucun pour l’instant']] as const).map(([v, l]) => (
                    <button key={v} type="button" onClick={() => set('incomeType', v)} className={cx('press rounded-2xl px-3 py-3 text-[14px] font-semibold ring-1', f.incomeType === v ? 'grad-accent text-white ring-transparent' : 'bg-surface-2 ring-line')}>{l}</button>
                  ))}
                </div>
              </Field>
              {f.incomeType !== 'none' && (
                <>
                  <Field label="Montant mensuel net"><Money value={f.income} onChange={(v) => set('income', v)} /></Field>
                  <Field label="Jour de versement habituel"><input className="field" inputMode="numeric" value={f.incomeDay} onChange={(e) => set('incomeDay', e.target.value.replace(/\D/g, '').slice(0, 2))} /></Field>
                  {f.incomeType === 'chomage' && (
                    <Field label="Date de fin de tes droits (facultatif)" hint="Visible dans ton espace France Travail. Elle permet d’anticiper la baisse de revenus.">
                      <input type="date" className="field" value={f.incomeEnd} onChange={(e) => set('incomeEnd', e.target.value)} />
                    </Field>
                  )}
                </>
              )}
            </StepShell>
          )}

          {step === 3 && (
            <StepShell title="Tes comptes" text="Indique tes soldes actuels. Laisse vide ce que tu n’as pas." onNext={() => go(4)}>
              <Field label="Compte courant"><Money value={f.checking} onChange={(v) => set('checking', v)} allowNegative /></Field>
              <Field label="Livret A"><Money value={f.livretA} onChange={(v) => set('livretA', v)} /></Field>
              <Field label="Espèces"><Money value={f.cash} onChange={(v) => set('cash', v)} /></Field>
              <Tip>Tes autres comptes (LEP, PEL, Revolut, crédit…) s’ajoutent ensuite en un geste dans Épargne et Comptes.</Tip>
            </StepShell>
          )}

          {step === 4 && (
            <StepShell title="Tout est prêt !" text="Ton espace démarre à zéro. Pour des prévisions justes, complète-le à ton rythme :" onNext={finish} nextLabel="C’est parti">
              {[
                ['Repeat', 'Tes charges fixes', 'Téléphone, abonnements, crédit…'],
                ['Gauge', 'Tes budgets', 'Courses, sorties, sport…'],
                ['Target', 'Tes objectifs', 'Épargne de sécurité, voyage, voiture…'],
                ['PiggyBank', 'Tes produits d’épargne', 'LEP, LDDS, assurance-vie…'],
              ].map(([i, t, d]) => (
                <div key={t} className="glass flex items-center gap-3 rounded-2xl p-3.5">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent/15 text-accent"><Icon name={i} size={19} /></span>
                  <div><p className="text-[15px] font-semibold">{t}</p><p className="text-[13px] text-muted">{d}</p></div>
                </div>
              ))}
              <p className="text-[13px] text-muted">Une carte « Bien démarrer » sur l’accueil te guidera pas à pas.</p>
            </StepShell>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

function StepShell({ title, text, children, onNext, nextLabel = 'Continuer', valid = true }: { title: string; text: string; children: React.ReactNode; onNext: () => void; nextLabel?: string; valid?: boolean }) {
  return (
    <div className="flex flex-1 flex-col pb-6">
      <h1 className="mt-4 text-[28px] font-bold tracking-tight">{title}</h1>
      <p className="mb-6 mt-1 text-[14.5px] text-muted">{text}</p>
      <div className="flex-1 space-y-4">{children}</div>
      <Button className="mt-8 w-full" onClick={onNext} disabled={!valid}>{nextLabel}</Button>
    </div>
  )
}

function Money({ value, onChange, allowNegative }: { value: string; onChange: (v: string) => void; allowNegative?: boolean }) {
  if (allowNegative) return <SignedAmountInput value={value} onChange={onChange} />
  return (
    <div className="relative">
      <input className="field num pr-9" inputMode="decimal" placeholder="0,00" value={value} onChange={(e) => onChange(e.target.value.replace(allowNegative ? /[^0-9.,-]/g : /[^0-9.,]/g, ''))} />
      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span>
    </div>
  )
}

function Line({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={cx('flex justify-between', bold && 'font-semibold')}>
      <span className={bold ? '' : 'text-muted'}>{label}</span>
      <span className={cx('num', value >= 0 && bold && 'text-good')}>{fmt(value)}</span>
    </div>
  )
}

function Tip({ children }: { children: React.ReactNode }) {
  return <div className="flex gap-2.5 rounded-2xl bg-accent/10 p-3.5 text-[13.5px] leading-relaxed"><Icon name="Sparkles" size={17} className="mt-0.5 shrink-0 text-accent" />{children}</div>
}
