import { AnimatePresence, animate, motion, useDragControls, useMotionValue, useTransform, type PanInfo } from 'framer-motion'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Icon } from './icons'
import { useStore } from '../lib/store'
import { fmt } from '../lib/utils'

export const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')

export const spring = { type: 'spring', stiffness: 420, damping: 34 } as const

export function haptic(ms = 8) {
  try { if (useStore.getState().data?.settings.haptics) navigator.vibrate?.(ms) } catch { /* iOS : non pris en charge */ }
}

// ---------------------------------------------------------------- Montants
export function useHidden() {
  return useStore((s) => s.data?.settings.hideAmounts ?? false)
}

/** Montant animé (compteur), masquable en mode discret */
export function Amount({ value, className, sign, decimals = true, animateValue = true }: { value: number; className?: string; sign?: boolean; decimals?: boolean; animateValue?: boolean }) {
  const hidden = useHidden()
  const mv = useMotionValue(animateValue ? 0 : value)
  const text = useTransform(mv, (v) => fmt(v, { sign, decimals }))
  const first = useRef(true)
  useEffect(() => {
    if (!animateValue) { mv.set(value); return }
    const c = animate(mv, value, { duration: first.current ? 0.9 : 0.45, ease: [0.22, 1, 0.36, 1] })
    first.current = false
    return () => c.stop()
  }, [value, animateValue, mv])
  if (hidden) return <span className={cx('num', className)}>•••• €</span>
  return <motion.span className={cx('num', className)}>{text}</motion.span>
}

export function Money({ value, className, sign, decimals = true }: { value: number; className?: string; sign?: boolean; decimals?: boolean }) {
  const hidden = useHidden()
  return <span className={cx('num', className)}>{hidden ? '•••• €' : fmt(value, { sign, decimals })}</span>
}

// ---------------------------------------------------------------- Cartes et mise en page
export function Card({ children, className, onClick, delay = 0 }: { children: ReactNode; className?: string; onClick?: () => void; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
      onClick={onClick}
      className={cx('glass rounded-[22px] p-4', onClick && 'press cursor-pointer', className)}
    >
      {children}
    </motion.div>
  )
}

export function SectionTitle({ children, action, onAction }: { children: ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-2.5 mt-6 flex items-center justify-between px-1">
      <h2 className="text-[15px] font-semibold tracking-tight text-ink">{children}</h2>
      {action && (
        <button onClick={onAction} className="press flex items-center gap-0.5 text-[13px] font-medium text-accent">
          {action} <Icon name="ChevronRight" size={15} />
        </button>
      )}
    </div>
  )
}

export function Page({ children, title, subtitle, back, right, className }: { children: ReactNode; title?: string; subtitle?: string; back?: boolean; right?: ReactNode; className?: string }) {
  const nav = useNavigate()
  return (
    <div className={cx('safe-top pb-nav mx-auto min-h-full max-w-xl px-4', className)}>
      {title && (
        <header className="sticky top-0 z-20 -mx-4 mb-2 flex items-center gap-2 px-4 pb-2 pt-2" style={{ background: 'linear-gradient(var(--bg) 70%, transparent)' }}>
          {back && (
            <button aria-label="Retour" onClick={() => nav(-1)} className="press glass -ml-1 grid h-9 w-9 place-items-center rounded-full">
              <Icon name="ChevronLeft" size={20} />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className={cx('truncate font-bold tracking-tight', back ? 'text-[20px]' : 'text-[30px] leading-tight')}>{title}</h1>
            {subtitle && <p className="truncate text-[13px] text-muted">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </div>
  )
}

// ---------------------------------------------------------------- Boutons
type BtnProps = { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; className?: string; type?: 'button' | 'submit'; disabled?: boolean; icon?: string; loading?: boolean; size?: 'md' | 'sm' }
export function Button({ children, onClick, variant = 'primary', className, type = 'button', disabled, icon, loading, size = 'md' }: BtnProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={() => { haptic(); onClick?.() }}
      className={cx(
        'press inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition disabled:opacity-45',
        size === 'md' ? 'h-12 px-5 text-[15px]' : 'h-9 px-3.5 text-[13px]',
        variant === 'primary' && 'grad-accent text-white shadow-[0_10px_30px_-12px_var(--accent)]',
        variant === 'secondary' && 'bg-surface-2 text-ink ring-1 ring-line',
        variant === 'ghost' && 'text-accent',
        variant === 'danger' && 'bg-bad/12 text-bad ring-1 ring-bad/25',
        className,
      )}
    >
      {loading ? <Icon name="Loader2" size={18} className="animate-spin" /> : icon ? <Icon name={icon} size={18} /> : null}
      {children}
    </button>
  )
}

export function IconButton({ name, onClick, label, className, badge }: { name: string; onClick?: () => void; label: string; className?: string; badge?: number }) {
  return (
    <button aria-label={label} onClick={() => { haptic(); onClick?.() }} className={cx('press glass relative grid h-10 w-10 place-items-center rounded-full', className)}>
      <Icon name={name} size={19} />
      {badge ? <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bad px-1 text-[10px] font-bold text-white">{badge > 9 ? '9+' : badge}</span> : null}
    </button>
  )
}

// ---------------------------------------------------------------- Formulaires
export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block px-1 text-[12.5px] font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block px-1 text-[12px] text-bad">{error}</span> : hint ? <span className="mt-1 block px-1 text-[12px] text-faint">{hint}</span> : null}
    </label>
  )
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: Array<{ value: T; label: string }>; className?: string }) {
  return (
    <div className={cx('relative flex rounded-[14px] bg-surface-2 p-1 ring-1 ring-line', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => { haptic(5); onChange(o.value) }} className="relative z-10 flex-1 rounded-[11px] px-2 py-2 text-[13px] font-semibold">
          {value === o.value && <motion.span layoutId={'seg-' + options.map((x) => x.value).join('')} transition={spring} className="absolute inset-0 -z-10 rounded-[11px] bg-[var(--surface-solid)] shadow-sm ring-1 ring-line" />}
          <span className={value === o.value ? 'text-ink' : 'text-muted'}>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label?: string; desc?: string }) {
  return (
    <button type="button" onClick={() => { haptic(5); onChange(!checked) }} className="flex w-full items-center gap-3 text-left">
      {label && (
        <span className="min-w-0 flex-1">
          <span className="block text-[15px]">{label}</span>
          {desc && <span className="block text-[12.5px] text-muted">{desc}</span>}
        </span>
      )}
      <span className={cx('relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors', checked ? 'bg-good' : 'bg-surface-2 ring-1 ring-line')}>
        <motion.span layout transition={spring} className={cx('absolute top-[3px] h-6 w-6 rounded-full bg-white shadow', checked ? 'right-[3px]' : 'left-[3px]')} />
      </span>
    </button>
  )
}

export function Range({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const fill = ((value - min) / (max - min || 1)) * 100
  return <input type="range" className="range" min={min} max={max} step={step} value={value} style={{ ['--fill' as any]: `${fill}%` }} onChange={(e) => onChange(Number(e.target.value))} />
}

// ---------------------------------------------------------------- Progression
export function Progress({ value, color, className, height = 8 }: { value: number; color?: string; className?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value))
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-surface-2', className)} style={{ height }}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${v * 100}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className="h-full rounded-full"
        style={{ background: color ?? 'linear-gradient(90deg, var(--accent), var(--accent-3))' }}
      />
    </div>
  )
}

export function Ring({ value, size = 64, stroke = 7, color, children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value))
  const id = useRef('rg' + Math.random().toString(36).slice(2)).current
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={color ?? 'var(--accent)'} />
            <stop offset="1" stopColor={color ?? 'var(--accent-3)'} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  )
}

export const stateColor = (s: 'ok' | 'watch' | 'over') => (s === 'over' ? 'var(--bad)' : s === 'watch' ? 'var(--warn)' : 'var(--good)')
export const stateLabel = (s: 'ok' | 'watch' | 'over') => (s === 'over' ? 'Dépassé' : s === 'watch' ? 'À surveiller' : 'Maîtrisé')

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent'; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
      tone === 'neutral' && 'bg-surface-2 text-muted', tone === 'good' && 'bg-good/15 text-good', tone === 'warn' && 'bg-warn/15 text-warn',
      tone === 'bad' && 'bg-bad/15 text-bad', tone === 'accent' && 'bg-accent/15 text-accent', className)}>
      {children}
    </span>
  )
}

export function CatIcon({ icon, color, size = 40 }: { icon?: string; color?: string; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-[13px]" style={{ width: size, height: size, background: `color-mix(in srgb, ${color ?? 'var(--accent)'} 17%, transparent)`, color: color ?? 'var(--accent)' }}>
      <Icon name={icon} size={size * 0.47} />
    </span>
  )
}

// ---------------------------------------------------------------- Écrans vides et chargement
export function Empty({ icon, title, text, action, onAction }: { icon: string; title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center px-6 py-10 text-center">
      <div className="relative mb-4">
        <div className="absolute inset-0 rounded-full blur-2xl" style={{ background: 'var(--glow-a)' }} />
        <div className="glass relative grid h-16 w-16 place-items-center rounded-[20px] text-accent"><Icon name={icon} size={28} /></div>
      </div>
      <p className="text-[16px] font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-[280px] text-[13.5px] leading-relaxed text-muted">{text}</p>}
      {action && <Button className="mt-5" size="sm" icon="Plus" onClick={onAction}>{action}</Button>}
    </motion.div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('shimmer rounded-xl', className)} />
}

// ---------------------------------------------------------------- Feuille modale (bottom sheet)
export function Sheet({ open, onClose, title, children, footer, full }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; footer?: ReactNode; full?: boolean }) {
  const y = useMotionValue(0)
  const controls = useDragControls()
  const opacity = useTransform(y, [0, 300], [1, 0.2])
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [open, onClose])
  const onDragEnd = (_: unknown, info: PanInfo) => { if (info.offset.y > 110 || info.velocity.y > 600) onClose() }
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]">
          <motion.div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ opacity }} onClick={onClose} />
          <motion.div
            role="dialog" aria-modal="true" aria-label={title}
            className={cx('absolute inset-x-0 bottom-0 mx-auto flex max-w-xl flex-col rounded-t-[28px] border-t border-line bg-[var(--surface-solid)] shadow-2xl', full ? 'top-[max(env(safe-area-inset-top),24px)]' : 'max-h-[92dvh]')}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            drag="y" dragListener={false} dragControls={controls} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={onDragEnd} style={{ y }}
          >
            <div className="flex shrink-0 cursor-grab touch-none flex-col items-center pt-2.5" onPointerDown={(e) => controls.start(e)}>
              <div className="h-[5px] w-10 rounded-full bg-faint/50" />
            </div>
            {title && (
              <div className="flex shrink-0 touch-none items-center justify-between px-5 pb-2 pt-3" onPointerDown={(e) => controls.start(e)}>
                <h3 className="text-[18px] font-bold tracking-tight">{title}</h3>
                <button aria-label="Fermer" onClick={onClose} className="press grid h-8 w-8 place-items-center rounded-full bg-surface-2"><Icon name="X" size={17} /></button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
            {footer && <div className="shrink-0 border-t border-line px-5 pb-[max(env(safe-area-inset-bottom),14px)] pt-3">{footer}</div>}
            {!footer && <div className="h-[env(safe-area-inset-bottom)] shrink-0" />}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ---------------------------------------------------------------- Confirmation
export function useConfirm() {
  const [state, setState] = useState<{ title: string; text?: string; confirm?: string; cancel?: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null)
  const ask = (o: { title: string; text?: string; confirm?: string; cancel?: string; danger?: boolean }) => new Promise<boolean>((resolve) => setState({ ...o, resolve }))
  const node = createPortal(
    <AnimatePresence>
      {state && (
        <div className="fixed inset-0 z-[80] grid place-items-center p-6">
          <motion.div className="absolute inset-0 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { state.resolve(false); setState(null) }} />
          <motion.div role="alertdialog" initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }} transition={spring}
            className="relative w-full max-w-[320px] rounded-[24px] bg-[var(--surface-solid)] p-5 text-center shadow-2xl ring-1 ring-line">
            <p className="text-[17px] font-bold">{state.title}</p>
            {state.text && <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{state.text}</p>}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => { state.resolve(false); setState(null) }}>{state.cancel ?? 'Annuler'}</Button>
              <Button variant={state.danger ? 'danger' : 'primary'} onClick={() => { state.resolve(true); setState(null) }}>{state.confirm ?? 'Confirmer'}</Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
  return [ask, node] as const
}

// ---------------------------------------------------------------- Lignes de liste
export function Row({ icon, color, title, subtitle, right, onClick, chevron }: { icon?: string; color?: string; title: ReactNode; subtitle?: ReactNode; right?: ReactNode; onClick?: () => void; chevron?: boolean }) {
  return (
    <div onClick={onClick} className={cx('flex items-center gap-3 py-2.5', onClick && 'press cursor-pointer')}>
      {icon && <CatIcon icon={icon} color={color} />}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{title}</div>
        {subtitle && <div className="truncate text-[12.5px] text-muted">{subtitle}</div>}
      </div>
      {right}
      {chevron && <Icon name="ChevronRight" size={17} className="text-faint" />}
    </div>
  )
}

export function Divider() {
  return <div className="my-0.5 h-px bg-line" />
}

export function Pill({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button type="button" onClick={() => { haptic(4); onClick?.() }} className={cx('press shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold ring-1 transition',
      active ? 'grad-accent text-white ring-transparent' : 'bg-surface-2 text-muted ring-line')}>
      {children}
    </button>
  )
}

/** Champ montant pouvant être négatif : le clavier de l'iPhone n'a pas de touche « − », d'où le bouton ± */
export function SignedAmountInput({ value, onChange, placeholder = '0,00' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const negative = value.trim().startsWith('-')
  const digits = value.replace(/-/g, '')
  const toggle = () => onChange(negative ? digits : `-${digits}`)
  return (
    <div className="flex items-stretch gap-2">
      <button type="button" onClick={toggle} aria-label={negative ? 'Rendre positif' : 'Rendre négatif'} aria-pressed={negative}
        className={`num shrink-0 rounded-2xl px-4 text-[18px] font-semibold ring-1 transition-colors ${negative ? 'bg-bad/15 text-bad ring-bad/40' : 'bg-surface-2 text-muted ring-line'}`}>
        {negative ? '−' : '+'}
      </button>
      <div className="relative flex-1">
        <input className={`field num pr-9 ${negative ? 'text-bad' : ''}`} inputMode="decimal" placeholder={placeholder} value={value}
          onChange={(e) => { const clean = e.target.value.replace(/[^0-9.,-]/g, ''); const neg = clean.includes('-') ? !negative || clean.startsWith('-') : negative; onChange((neg ? '-' : '') + clean.replace(/-/g, '')) }} />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span>
      </div>
    </div>
  )
}
