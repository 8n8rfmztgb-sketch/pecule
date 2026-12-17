import { SpaceLinks } from '../components/SpaceLinks'
import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { answerLocally, financialSummaryForAI, generateInsights, monthlyReport, weeklyReport, type Insight } from '../lib/coach'
import { authedFetch, cloudConfigured } from '../lib/supabase'
import { fmt, monthKey, shiftMonth, today, capitalize, monthName } from '../lib/utils'
import { monthJournal } from '../lib/extras'
import { useNavigate as useNav2 } from 'react-router-dom'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Page, Pill, Segmented, Sheet, Toggle, cx } from '../components/ui'

const TONES: Record<Insight['severity'], { color: string; label: string }> = {
  danger: { color: 'var(--bad)', label: 'Alerte' },
  warning: { color: 'var(--warn)', label: 'À surveiller' },
  info: { color: 'var(--accent)', label: 'Conseil' },
  success: { color: 'var(--good)', label: 'Bravo' },
}

export function InsightCard({ insight, delay = 0, compact }: { insight: Insight; delay?: number; compact?: boolean }) {
  const nav = useNavigate()
  const tone = TONES[insight.severity]
  return (
    <Card delay={delay} className={cx('relative h-full overflow-hidden', compact && '!p-3.5')}>
      <div className="absolute inset-y-0 left-0 w-1" style={{ background: tone.color }} />
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${tone.color} 15%, transparent)`, color: tone.color }}><Icon name={insight.icon} size={18} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-[14.5px] font-semibold leading-snug">{insight.title}</p>
          </div>
          <p className={cx('mt-1 text-[13px] leading-relaxed text-muted', compact && 'line-clamp-4')}>{insight.body}</p>
          <div className="mt-2 flex items-center gap-2">
            {insight.action && <button onClick={() => nav(insight.action!.to)} className="text-[13px] font-semibold text-accent">{insight.action.label} →</button>}
            {insight.impact ? <Badge tone="good">+{fmt(insight.impact, { decimals: false })}/an</Badge> : null}
          </div>
        </div>
      </div>
    </Card>
  )
}

type Msg = { role: 'user' | 'assistant'; text: string; source?: 'local' | 'ia' }

const SUGGESTIONS = [
  'Combien puis-je dépenser par jour ?',
  'Où part mon argent ?',
  'Combien devrais-je épargner ?',
  'Puis-je acheter un vélo à 300 € ?',
  'Combien de temps puis-je tenir sans revenus ?',
  'Où en est mon objectif ?',
  'Quel est mon score ?',
]

export default function Coach() {
  const data = useData()
  const [tab, setTab] = useState<'conseils' | 'chat' | 'bilans'>('conseils')
  const insights = useMemo(() => generateInsights(data), [data])
  return (
    <Page title="Coach" subtitle="Analyse locale de tes données, sans jugement">
      <SpaceLinks space="coach" />
      <Segmented className="mb-4" value={tab} onChange={setTab} options={[{ value: 'conseils', label: 'Conseils' }, { value: 'chat', label: 'Discussion' }, { value: 'bilans', label: 'Bilans' }]} />
      {tab === 'conseils' && (
        <div className="space-y-3">
          {insights.length === 0 && <Card><p className="text-[14px] text-muted">Tout est sous contrôle. Continue d’enregistrer tes dépenses : plus j’ai de données, plus mes conseils sont précis.</p></Card>}
          {insights.map((i, k) => <InsightCard key={i.id} insight={i} delay={k * 0.03} />)}
          <p className="px-2 pt-2 text-center text-[12px] text-faint">Ces conseils sont générés par des règles de calcul sur ton appareil. Ils ne constituent pas un conseil en investissement.</p>
        </div>
      )}
      {tab === 'chat' && <Chat />}
      {tab === 'bilans' && <Reports />}
    </Page>
  )
}

function Chat() {
  const data = useData()
  const updateSettings = useStore((s) => s.updateSettings)
  const user = useStore((s) => s.userEmail)
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ role: 'assistant', text: `Salut${data.settings.firstName ? ' ' + data.settings.firstName : ''} ! Pose-moi une question sur tes finances : je réponds à partir de tes vraies données.`, source: 'local' }])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [consent, setConsent] = useState(false)
  const [left, setLeft] = useState<number | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const aiAvailable = cloudConfigured && Boolean(user)
  const useAI = aiAvailable && data.settings.aiEnabled

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, busy])

  const send = async (q: string) => {
    const text = q.trim()
    if (!text || busy) return
    setInput('')
    const history = [...msgs, { role: 'user' as const, text }]
    setMsgs(history)
    setBusy(true)
    try {
      if (useAI) {
        const r = await authedFetch('coach', { method: 'POST', body: JSON.stringify({ question: text, summary: financialSummaryForAI(data), history: history.slice(-8).map((m) => ({ role: m.role, content: m.text })) }) })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j.error || 'indisponible')
        if (typeof j.left === 'number') setLeft(j.left)
        setMsgs((m) => [...m, { role: 'assistant', text: j.answer, source: 'ia' }])
      } else {
        await new Promise((r) => setTimeout(r, 450))
        setMsgs((m) => [...m, { role: 'assistant', text: answerLocally(text, data), source: 'local' }])
      }
    } catch (e) {
      const why = e instanceof Error && e.message && e.message !== 'indisponible' ? e.message : 'L’IA avancée est indisponible'
      setMsgs((m) => [...m, { role: 'assistant', text: answerLocally(text, data) + `\n\n(${why} : réponse calculée localement.)`, source: 'local' }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col">
      <AiConsentSheet open={consent} onClose={() => setConsent(false)} />
      <Card className="mb-3 !p-3">
        <div className="flex items-center gap-3">
          <span className={cx('grid h-9 w-9 place-items-center rounded-xl', useAI ? 'grad-accent text-white' : 'bg-surface-2 text-accent')}><Icon name={useAI ? 'Sparkles' : 'Bot'} size={18} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold">{useAI ? 'IA avancée activée' : 'Coach local (gratuit, hors ligne)'}</p>
            <p className="text-[12px] text-muted">{aiAvailable ? 'Seul un résumé chiffré est envoyé, jamais tes opérations. Tu choisis ce qui est partagé.' + (left !== null && useAI ? ` ${left} question${left > 1 ? 's' : ''} IA restante${left > 1 ? 's' : ''} aujourd’hui.` : '') : 'IA avancée facultative : nécessite un compte et une clé côté serveur.'}</p>
          </div>
          {aiAvailable && (
            <button onClick={() => (useAI ? updateSettings({ aiEnabled: false }) : setConsent(true))} className={cx('rounded-full px-3 py-1.5 text-[12px] font-semibold', useAI ? 'bg-surface-2' : 'grad-accent text-white')}>{useAI ? 'Local' : 'Activer'}</button>
          )}
        </div>
      </Card>
      <div className="space-y-2.5">
        <AnimatePresence initial={false}>
          {msgs.map((m, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[85%] whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-[14.5px] leading-relaxed', m.role === 'user' ? 'grad-accent rounded-br-md text-white' : 'glass rounded-bl-md')}>
                <RichText text={m.text} />
                {m.role === 'assistant' && i > 0 && <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-faint">{m.source === 'ia' ? 'IA avancée' : 'Calcul local'}</p>}
              </div>
            </motion.div>
          ))}
          {busy && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass flex w-16 items-center justify-center gap-1 rounded-[20px] rounded-bl-md px-4 py-3.5">
              {[0, 1, 2].map((d) => <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-muted" animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 0.8, delay: d * 0.15 }} />)}
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={end} />
      </div>
      <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4">
        {SUGGESTIONS.map((s) => <Pill key={s} onClick={() => send(s)}>{s}</Pill>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void send(input) }} className="sticky bottom-[calc(env(safe-area-inset-bottom)+96px)] mt-3 flex gap-2">
        <input className="field glass !rounded-full" placeholder="Pose ta question…" value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} enterKeyHint="send" />
        <button type="submit" aria-label="Envoyer" disabled={!input.trim() || busy} className="press grad-accent grid h-12 w-12 shrink-0 place-items-center rounded-full text-white disabled:opacity-40"><Icon name="Send" size={19} /></button>
      </form>
    </div>
  )
}

function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return <>{parts.map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))}</>
}

function Reports() {
  const data = useData()
  const nav2 = useNav2()
  const journal = useMemo(() => Array.from({ length: 6 }, (_, k) => shiftMonth(monthKey(today()), -k)).map((m) => ({ m, text: monthJournal(data, m) })).filter((j) => j.text), [data])
  const best = useMemo(() => [...data.accounts].filter((a) => !a.deleted && !a.archived && (a.type === 'lep' || a.type === 'livret_a' || a.type === 'livret')).sort((a, b) => (b.type === 'lep' ? 1 : 0) - (a.type === 'lep' ? 1 : 0) || (b.rate ?? 0) - (a.rate ?? 0))[0], [data.accounts])
  const from = data.accounts.find((a) => !a.deleted && a.type === 'courant')
  const w = useMemo(() => weeklyReport(data), [data])
  const cur = monthKey(today())
  const [mk, setMk] = useState(shiftMonth(cur, -1))
  const m = useMemo(() => monthlyReport(data, mk), [data, mk])
  return (
    <div className="space-y-3">
      <Card>
        <div className="mb-2 flex items-center gap-2"><Icon name="CalendarDays" size={18} className="text-accent" /><p className="font-semibold">{w.title}</p></div>
        <ul className="space-y-1.5 text-[14px]">{w.lines.map((l) => <li key={l} className="flex gap-2"><span className="text-accent">•</span>{l}</li>)}</ul>
        {w.roundUp.total > 0 && best && from && (
          <button onClick={() => useStore.getState().openAdd({ kind: 'transfer', preset: { amount: w.roundUp.total, accountId: from.id, toAccountId: best.id, description: 'Arrondi de la semaine' } })} className="press mt-3 w-full rounded-2xl bg-good/12 px-3 py-2.5 text-[13.5px] font-semibold text-good">
            Virer {fmt(w.roundUp.total)} sur ton {best.name}
          </button>
        )}
      </Card>
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2"><Icon name="BarChart3" size={18} className="text-accent" /><p className="font-semibold">{m.title}</p></div>
          <div className="flex gap-1">
            <button aria-label="Mois précédent" onClick={() => setMk(shiftMonth(mk, -1))} className="press grid h-8 w-8 place-items-center rounded-full bg-surface-2"><Icon name="ChevronLeft" size={16} /></button>
            <button aria-label="Mois suivant" disabled={mk >= cur} onClick={() => setMk(shiftMonth(mk, 1))} className="press grid h-8 w-8 place-items-center rounded-full bg-surface-2 disabled:opacity-30"><Icon name="ChevronRight" size={16} /></button>
          </div>
        </div>
        {m.income === 0 && m.expenses === 0 ? <p className="text-[14px] text-muted">Pas encore de données pour ce mois.</p> : (
          <ul className="space-y-1.5 text-[14px]">{m.lines.map((l) => <li key={l} className="flex gap-2"><span className="text-accent">•</span>{l}</li>)}</ul>
        )}
      </Card>
      <Card>
        <div className="mb-2 flex items-center gap-2"><Icon name="NotebookPen" size={18} className="text-accent" /><p className="font-semibold">Journal des mois</p></div>
        {journal.length === 0 && <p className="text-[14px] text-muted">Ton journal s’écrira au fil des mois.</p>}
        <div className="space-y-3">{journal.map((j) => <div key={j.m}><p className="text-[12px] font-semibold text-muted">{capitalize(monthName(j.m))}</p><p className="text-[14px] leading-relaxed">{j.text}</p></div>)}</div>
      </Card>
      <button onClick={() => nav2('/bilan-annee')} className="press grad-hero flex w-full items-center gap-3 rounded-[22px] p-4 text-left text-white">
        <Icon name="PartyPopper" size={24} /><span className="flex-1"><span className="block text-[15px] font-bold">Ton bilan de l’année</span><span className="text-[12.5px] text-white/80">En version animée, façon stories</span></span><Icon name="ChevronRight" size={18} />
      </button>
      <p className="px-2 text-center text-[12px] text-faint">Les bilans te sont aussi envoyés en notification (dimanche soir et le 1er du mois) si tu les as activés.</p>
    </div>
  )
}


/** Consentement avant d'activer l'IA : ce qui part exactement, et ce que l'on choisit de partager */
function AiConsentSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const updateSettings = useStore((st) => st.updateSettings)
  const [share, setShare] = useState(data.settings.aiShare ?? { names: false, profile: false })
  const preview = useMemo(() => JSON.stringify(financialSummaryForAI({ ...data, settings: { ...data.settings, aiShare: share } }), null, 1), [data, share])
  return (
    <Sheet open={open} onClose={onClose} title="Activer l’IA avancée ?">
      <div className="space-y-3 text-[13.5px] leading-relaxed">
        <p className="text-muted">À chaque question, l’IA (Gemini, de Google) reçoit un <b>résumé chiffré</b> de ta situation : totaux du mois, soldes, budgets, objectifs. <b>Jamais la liste de tes opérations</b>, ni tes justificatifs.</p>
        <Toggle checked={share.names} onChange={(v) => setShare({ ...share, names: v })} label="Partager les noms" desc="Noms de tes charges, budgets et objectifs. Sinon : « Charge 1 », « Objectif 2 »…" />
        <Toggle checked={share.profile} onChange={(v) => setShare({ ...share, profile: v })} label="Partager mon profil" desc="Âge, logement et projets, pour des conseils plus adaptés." />
        <details className="rounded-2xl bg-surface-2 p-3 ring-1 ring-line">
          <summary className="cursor-pointer font-semibold">Voir exactement ce qui sera envoyé</summary>
          <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap text-[11px] leading-snug text-muted">{preview}</pre>
        </details>
        <p className="text-[12px] leading-relaxed text-faint">But : répondre à ta question, rien d’autre. Ta question et les messages précédents de la conversation partent aussi. Avec l’offre payante utilisée par Pécule, Google n’entraîne pas ses modèles sur ces données ; il peut les conserver un temps limité selon ses conditions. Pécule ne garde que le nombre de questions posées par jour, pas leur contenu. Tu peux revenir au coach local, gratuit et sans envoi, à tout moment.</p>
        <Button className="w-full" icon="Sparkles" onClick={() => { updateSettings({ aiShare: share, aiEnabled: true }); onClose() }}>J’accepte et j’active</Button>
      </div>
    </Sheet>
  )
}
