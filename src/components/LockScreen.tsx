import { motion, useAnimation } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { biometricEnabled, isLegacyHash, hashPin, lockDelayLeft, registerFailure, resetFailures, unlockWithBiometric, verifyPin } from '../lib/lock'
import { Icon } from './icons'
import { cx, haptic } from './ui'

export function PinPad({ onComplete, title, subtitle, error }: { onComplete: (pin: string) => void; title: string; subtitle?: string; error?: boolean }) {
  const [pin, setPin] = useState('')
  const ctl = useAnimation()
  const press = async (d: string) => {
    haptic(6)
    const next = (pin + d).slice(0, 4)
    setPin(next)
    if (next.length === 4) {
      setTimeout(() => { onComplete(next); setPin('') }, 120)
    }
  }
  useEffect(() => { if (error) void ctl.start({ x: [0, -12, 12, -8, 8, 0], transition: { duration: 0.4 } }) }, [error, ctl])
  return (
    <div className="flex flex-col items-center">
      <div className="grad-hero mb-5 grid h-16 w-16 place-items-center rounded-[22px] text-white"><Icon name="Lock" size={28} /></div>
      <p className="text-[20px] font-bold">{title}</p>
      {subtitle && <p className="mt-1 text-[14px] text-muted">{subtitle}</p>}
      <motion.div animate={ctl} className="my-8 flex gap-4">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx('h-3.5 w-3.5 rounded-full transition', i < pin.length ? 'bg-accent scale-110' : 'bg-surface-2 ring-1 ring-line')} />
        ))}
      </motion.div>
      <div className="grid grid-cols-3 gap-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k === '' ? <span key={i} /> : (
            <button key={i} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}
              className="press glass grid h-[72px] w-[72px] place-items-center rounded-full text-[26px] font-medium">
              {k === '⌫' ? <Icon name="ArrowLeft" size={22} /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  )
}

export function LockScreen() {
  const hash = useStore((s) => s.data?.settings.pinHash)
  const setLocked = useStore((s) => s.setLocked)
  const updateSettings = useStore((s) => s.updateSettings)
  const [err, setErr] = useState(0)
  const [wait, setWait] = useState(lockDelayLeft())
  const bio = biometricEnabled()

  useEffect(() => {
    if (wait <= 0) return
    const t = setInterval(() => setWait(lockDelayLeft()), 500)
    return () => clearInterval(t)
  }, [wait])

  const tryBio = async () => { if (await unlockWithBiometric()) { resetFailures(); setLocked(false) } }
  // Face ID proposé dès l'ouverture
  useEffect(() => { if (bio) void tryBio() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const secs = Math.ceil(wait / 1000)
  return (
    <div className="safe-top grid min-h-full place-items-center px-6">
      <div className="flex flex-col items-center">
        {wait > 0 ? (
          <div className="flex flex-col items-center py-16 text-center">
            <div className="grad-hero mb-5 grid h-16 w-16 place-items-center rounded-[22px] text-white"><Icon name="Hourglass" size={28} /></div>
            <p className="text-[20px] font-bold">Trop d’essais</p>
            <p className="mt-1 text-[14px] text-muted">Réessaie dans {secs >= 60 ? `${Math.ceil(secs / 60)} min` : `${secs} s`}.</p>
          </div>
        ) : (
          <PinPad
            key={err}
            error={err > 0}
            title="Pécule est verrouillé"
            subtitle={err ? 'Code incorrect, réessaie.' : 'Saisis ton code à 4 chiffres'}
            onComplete={async (pin) => {
              if (hash && (await verifyPin(pin, hash))) {
                resetFailures()
                // Ancien format d'empreinte : remplacé par le nouveau, salé, sans rien demander
                if (isLegacyHash(hash)) updateSettings({ pinHash: await hashPin(pin) })
                setLocked(false)
              } else {
                const r = registerFailure()
                setErr((e) => e + 1)
                if (r.wait) setWait(r.wait)
              }
            }}
          />
        )}
        {bio && wait <= 0 && (
          <button onClick={tryBio} className="press mt-6 flex items-center gap-2 rounded-full bg-surface-2 px-4 py-2.5 text-[14px] font-semibold ring-1 ring-line">
            <Icon name="ScanSearch" size={17} /> Utiliser Face ID
          </button>
        )}
      </div>
    </div>
  )
}
