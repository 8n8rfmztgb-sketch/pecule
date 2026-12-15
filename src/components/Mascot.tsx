// Mascotte de Pécule : personnage original dessiné en SVG (aucune image externe).
// Il change d'expression selon ta situation et peut tenir l'icône d'une catégorie.
import { motion } from 'framer-motion'
import { useId } from 'react'
import { Icon } from './icons'

export type Mood = 'happy' | 'neutral' | 'worried' | 'party'

const SKIN = '#f3c49e'
const SKIN_D = '#d99a72'
const HAIR = '#3b2418'
const HAIR_L = '#5a3828'

function Face({ mood, uid }: { mood: Mood; uid: string }) {
  const brows = {
    happy: ['M68 80 Q80 72 91 79', 'M109 79 Q120 72 132 80'],
    party: ['M68 78 Q80 68 91 76', 'M109 76 Q120 68 132 78'],
    neutral: ['M69 80 L91 79', 'M109 79 L131 80'],
    worried: ['M69 82 Q80 80 91 74', 'M109 74 Q120 80 131 82'],
  }[mood]
  return (
    <g>
      {brows.map((d, i) => <path key={i} d={d} stroke={HAIR} strokeWidth="4" strokeLinecap="round" fill="none" />)}
      <motion.g style={{ transformOrigin: '100px 100px' }} animate={{ scaleY: [1, 1, 0.12, 1, 1] }} transition={{ duration: 4.2, repeat: Infinity, times: [0, 0.46, 0.5, 0.54, 1], delay: 0.8 }}>
        {[80, 120].map((x) => (
          <g key={x}>
            <ellipse cx={x} cy="99" rx="7.5" ry={mood === 'party' ? 4 : 9.5} fill="#24160f" />
            {mood !== 'party' && <circle cx={x + 2.6} cy="95.5" r="2.6" fill="#fff" />}
          </g>
        ))}
      </motion.g>
      <ellipse cx="68" cy="117" rx="9" ry="5" fill="#ff8f8f" opacity="0.45" />
      <ellipse cx="132" cy="117" rx="9" ry="5" fill="#ff8f8f" opacity="0.45" />
      {mood === 'happy' && <path d="M88 123 Q100 135 112 123 Q100 128 88 123Z" fill="#7a2e22" stroke="#7a2e22" strokeWidth="3" strokeLinejoin="round" />}
      {mood === 'party' && <path d="M84 120 Q100 142 116 120 Z" fill="#7a2e22" />}
      {mood === 'party' && <path d="M91 130 Q100 137 109 130 Q100 133 91 130Z" fill="#ff8a7a" />}
      {mood === 'neutral' && <path d="M91 126 Q100 130 109 126" stroke="#7a2e22" strokeWidth="3.5" strokeLinecap="round" fill="none" />}
      {mood === 'worried' && <path d="M90 130 Q100 122 110 130" stroke="#7a2e22" strokeWidth="3.5" strokeLinecap="round" fill="none" />}
      {mood === 'worried' && (
        <motion.path d="M152 72 C147 80 147 86 152 88 C157 86 157 80 152 72Z" fill={`url(#${uid}-drop)`} animate={{ y: [0, 3, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />
      )}
    </g>
  )
}

function Head({ mood, uid }: { mood: Mood; uid: string }) {
  return (
    <g>
      <circle cx="44" cy="102" r="11" fill={SKIN_D} />
      <circle cx="156" cy="102" r="11" fill={SKIN_D} />
      <circle cx="100" cy="96" r="58" fill={`url(#${uid}-skin)`} />
      {/* cheveux */}
      <path d="M40 98 C32 46 64 22 100 22 C140 22 170 46 160 98 C156 80 148 66 134 58 C122 70 98 72 80 64 C66 70 50 80 40 98Z" fill={`url(#${uid}-hair)`} />
      <path d="M78 30 C90 40 112 44 132 38" stroke={HAIR_L} strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.6" />
      <rect x="126" y="50" width="22" height="8" rx="4" transform="rotate(-28 137 54)" fill="var(--accent-3, #ffa37a)" />
      <Face mood={mood} uid={uid} />
    </g>
  )
}

function Defs({ uid }: { uid: string }) {
  return (
    <defs>
      <radialGradient id={`${uid}-skin`} cx="38%" cy="32%" r="75%"><stop offset="0" stopColor="#fbdcc0" /><stop offset="0.6" stopColor={SKIN} /><stop offset="1" stopColor={SKIN_D} /></radialGradient>
      <linearGradient id={`${uid}-hair`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={HAIR_L} /><stop offset="1" stopColor={HAIR} /></linearGradient>
      <linearGradient id={`${uid}-shirt`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--accent-2, #8b5cf6)" /><stop offset="1" stopColor="var(--accent, #5b5ff0)" /></linearGradient>
      <linearGradient id={`${uid}-pants`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f4a3a" /><stop offset="1" stopColor="#1f3328" /></linearGradient>
      <linearGradient id={`${uid}-drop`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d6f1ff" /><stop offset="1" stopColor="#7cc7f2" /></linearGradient>
    </defs>
  )
}

/** Tête seule : sert de bulle flottante */
export function MascotHead({ size = 56, mood = 'happy', talking = false }: { size?: number; mood?: Mood; talking?: boolean }) {
  const uid = 'mh' + useId().replace(/:/g, '')
  return (
    <motion.div style={{ width: size, height: size }} className="relative"
      animate={talking ? { rotate: [0, -6, 5, -3, 0], y: [0, -3, 0] } : { y: [0, -3, 0], rotate: [0, 2, 0] }}
      transition={{ duration: talking ? 1 : 3.4, repeat: Infinity, ease: 'easeInOut' }}>
      <svg viewBox="30 16 140 140" width={size} height={size} style={{ filter: 'drop-shadow(0 6px 10px rgba(0,0,0,.28))', overflow: 'visible' }} aria-hidden="true">
        <Defs uid={uid} />
        <Head mood={mood} uid={uid} />
      </svg>
    </motion.div>
  )
}

/** Personnage entier, avec respiration ; `holding` = icône de catégorie dans la main */
export function Mascot({ mood = 'happy', holding, holdColor, height = 360 }: { mood?: Mood; holding?: string; holdColor?: string; height?: number }) {
  const uid = 'mb' + useId().replace(/:/g, '')
  const width = (height * 200) / 380
  return (
    <div className="relative" style={{ width, height }}>
      <svg viewBox="0 0 200 380" width={width} height={height} style={{ overflow: 'visible' }} aria-hidden="true">
        <Defs uid={uid} />
        <ellipse cx="100" cy="364" rx="60" ry="9" fill="#000" opacity="0.12" />
        {/* jambes et chaussures */}
        <rect x="72" y="248" width="25" height="104" rx="12" fill={`url(#${uid}-pants)`} />
        <rect x="103" y="248" width="25" height="104" rx="12" fill={`url(#${uid}-pants)`} />
        <ellipse cx="82" cy="356" rx="20" ry="10" fill="#f4f1ea" />
        <ellipse cx="118" cy="356" rx="20" ry="10" fill="#f4f1ea" />
        <motion.g style={{ transformOrigin: '100px 250px' }} animate={{ scaleY: [1, 1.012, 1], y: [0, -1.5, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
          {/* bras gauche */}
          <path d="M64 180 L52 220" stroke={`url(#${uid}-shirt)`} strokeWidth="21" strokeLinecap="round" />
          <path d="M52 220 L48 252" stroke={SKIN} strokeWidth="17" strokeLinecap="round" />
          {/* buste */}
          <rect x="58" y="160" width="84" height="100" rx="34" fill={`url(#${uid}-shirt)`} />
          <path d="M66 176 C80 196 120 196 134 176" stroke="#fff" strokeOpacity="0.18" strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M60 248 L140 248" stroke="#1a2b22" strokeWidth="8" strokeLinecap="round" opacity="0.5" />
          {/* bras droit : levé s'il tient quelque chose */}
          {holding ? (
            <>
              <path d="M136 180 L156 206" stroke={`url(#${uid}-shirt)`} strokeWidth="21" strokeLinecap="round" />
              <path d="M156 206 L150 176" stroke={SKIN} strokeWidth="17" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M136 180 L148 220" stroke={`url(#${uid}-shirt)`} strokeWidth="21" strokeLinecap="round" />
              <path d="M148 220 L152 252" stroke={SKIN} strokeWidth="17" strokeLinecap="round" />
            </>
          )}
          <rect x="88" y="138" width="24" height="28" rx="10" fill={SKIN_D} />
          <motion.g style={{ transformOrigin: '100px 150px' }} animate={{ rotate: mood === 'worried' ? [0, -3, 0] : [0, 2.5, 0, -1.5, 0] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}>
            <Head mood={mood} uid={uid} />
          </motion.g>
        </motion.g>
      </svg>
      {holding && (
        <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 14, delay: 0.2 }}
          className="absolute grid place-items-center rounded-2xl bg-white shadow-lg"
          style={{ width: height * 0.13, height: height * 0.13, left: (width * 150) / 200 - height * 0.065, top: (height * 166) / 380 - height * 0.065, color: holdColor ?? '#f97362' }}>
          <Icon name={holding} size={height * 0.07} />
        </motion.div>
      )}
    </div>
  )
}
