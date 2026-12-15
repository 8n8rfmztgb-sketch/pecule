// Bilan de l'année animé, façon « stories » : touche à droite pour avancer, à gauche pour revenir.
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData } from '../lib/store'
import { yearWrapped } from '../lib/extras'
import { capitalize, fmt, fmtDate, monthName, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Mascot, type Mood } from '../components/Mascot'

const BGS = ['#5b3fd6', '#0f766e', '#c2410c', '#1d4ed8', '#be185d', '#7c3aed', '#065f46', '#111827']
const DURATION = 6500

export default function YearWrapped() {
  const data = useData()
  const nav = useNavigate()
  const t = today()
  const year = t.slice(5, 7) === '01' ? Number(t.slice(0, 4)) - 1 : Number(t.slice(0, 4))
  const w = useMemo(() => yearWrapped(data, year, t), [data, year, t])
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)

  const slides: Array<{ mood: Mood; content: React.ReactNode }> = [
    { mood: 'party', content: <><Big>Ton année {year}</Big><Sub>avec Pécule</Sub><Note>{w.months > 0 ? `${w.months} mois suivis à la loupe. On fait le bilan ?` : 'Pas encore assez de données : reviens après quelques semaines d’utilisation.'}</Note></> },
    { mood: 'neutral', content: <><Sub>Tu as dépensé</Sub><Big>{fmt(w.expenses, { decimals: false })}</Big><div className="mt-5 space-y-2">{w.topCats.map((c, k) => <Row key={c.name} rank={k + 1} label={c.name} value={fmt(c.value, { decimals: false })} />)}</div></> },
    { mood: w.saved > 0 ? 'happy' : 'neutral', content: <><Sub>Tu as mis de côté</Sub><Big>{fmt(w.saved, { decimals: false })}</Big>{w.best && w.best.saved > 0 && <Note>Ton meilleur mois : {capitalize(monthName(w.best.mk))}, avec {fmt(w.best.saved, { decimals: false })} épargnés.</Note>}</> },
    { mood: 'happy', content: <><Sub>Ton mois le plus économe</Sub><Big>{w.thrift ? capitalize(monthName(w.thrift.mk).split(' ')[0]) : '—'}</Big>{w.thrift && <Note>Seulement {fmt(w.thrift.exp, { decimals: false })} de dépenses.</Note>}</> },
    { mood: 'party', content: <><Sub>Journées sans aucune dépense</Sub><Big>{w.noSpend}</Big><Note>{w.goalsDone.length ? `Et ${w.goalsDone.length} objectif${w.goalsDone.length > 1 ? 's' : ''} atteint${w.goalsDone.length > 1 ? 's' : ''} : ${w.goalsDone.map((g) => g.name).join(', ')}.` : 'Chaque journée sans dépense, c’est un petit pas vers tes projets.'}</Note></> },
    { mood: 'neutral', content: <><Sub>Ton lieu préféré</Sub><Big small>{w.fav ? w.fav[0] : '—'}</Big>{w.fav && <Note>{w.fav[1]} passages cette année.</Note>}{w.biggest && <Note>Plus grosse dépense : {w.biggest.description || 'sans libellé'}, {fmt(w.biggest.amount, { decimals: false })} le {fmtDate(w.biggest.date, 'day')}.</Note>}</> },
    { mood: 'happy', content: <><Sub>Ton journal de l’année</Sub><div className="mt-4 max-h-[42vh] space-y-3 overflow-y-auto pr-1 text-left">{w.journal.filter((j) => j.text).map((j) => <p key={j.mk} className="rounded-2xl bg-white/12 p-3 text-[14px] leading-relaxed">{j.text}</p>)}</div></> },
    { mood: 'party', content: <><Big>Rendez-vous en {year + 1}</Big><Note>Même cap : sécuriser ton épargne et faire grandir tes projets.</Note><button onClick={() => nav(-1)} className="press mt-8 rounded-full bg-white px-6 py-3 text-[15px] font-bold text-black">Terminer</button></> },
  ]

  useEffect(() => {
    if (paused || i >= slides.length - 1) return
    const id = setTimeout(() => setI((x) => Math.min(slides.length - 1, x + 1)), DURATION)
    return () => clearTimeout(id)
  }, [i, paused])

  return (
    <motion.div className="fixed inset-0 z-[70] overflow-hidden text-white" animate={{ background: BGS[i % BGS.length] }} transition={{ duration: 0.6 }}
      onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)}>
      <div className="absolute inset-x-3 top-[max(env(safe-area-inset-top),12px)] z-10 flex gap-1">
        {slides.map((_, k) => (
          <div key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
            {k < i ? <div className="h-full w-full bg-white" /> : k === i ? <motion.div key={i} className="h-full bg-white" initial={{ width: 0 }} animate={{ width: paused ? undefined : '100%' }} transition={{ duration: DURATION / 1000, ease: 'linear' }} /> : null}
          </div>
        ))}
      </div>
      <button aria-label="Fermer" onClick={() => nav(-1)} className="absolute right-4 top-[calc(max(env(safe-area-inset-top),12px)+14px)] z-20 grid h-9 w-9 place-items-center rounded-full bg-black/25"><Icon name="X" size={18} /></button>
      <button aria-label="Précédent" className="absolute inset-y-0 left-0 z-[5] w-1/3" onClick={() => setI(Math.max(0, i - 1))} />
      <button aria-label="Suivant" className="absolute inset-y-0 right-0 z-[5] w-2/3" onClick={() => setI(Math.min(slides.length - 1, i + 1))} />
      <AnimatePresence mode="wait">
        <motion.div key={i} initial={{ opacity: 0, y: 30, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none relative z-[6] mx-auto flex h-full max-w-md flex-col items-center justify-center px-7 text-center [&_button]:pointer-events-auto [&_.overflow-y-auto]:pointer-events-auto">
          <div className="mb-4"><Mascot mood={slides[i].mood} height={200} /></div>
          {slides[i].content}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  )
}

const Big = ({ children, small }: { children: React.ReactNode; small?: boolean }) => <p className={'num font-black leading-none tracking-tight ' + (small ? 'text-[34px]' : 'text-[52px]')}>{children}</p>
const Sub = ({ children }: { children: React.ReactNode }) => <p className="mb-2 text-[17px] font-semibold text-white/80">{children}</p>
const Note = ({ children }: { children: React.ReactNode }) => <p className="mt-4 text-[15px] leading-relaxed text-white/85">{children}</p>
const Row = ({ rank, label, value }: { rank: number; label: string; value: string }) => (
  <div className="flex w-72 items-center gap-3 rounded-2xl bg-white/15 px-4 py-2.5 text-left"><span className="text-[18px] font-black">{rank}</span><span className="flex-1 text-[15px] font-semibold">{label}</span><span className="num font-bold">{value}</span></div>
)
