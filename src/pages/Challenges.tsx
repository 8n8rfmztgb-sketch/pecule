import { SpaceLinks } from '../components/SpaceLinks'
import { motion } from 'framer-motion'
import { useEffect, useMemo } from 'react'
import { useData, useStore } from '../lib/store'
import { alive, noSpendDays, records } from '../lib/finance'
import { achievements, challengeProgress, challengeTemplates } from '../lib/gamification'
import { addDays, capitalize, fmtDate, monthName, startOfWeek, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Money, Page, Progress, SectionTitle, Toggle, cx } from '../components/ui'

export default function Challenges() {
  const data = useData()
  const { upsert, toast, setCelebrate, updateSettings } = useStore.getState()
  const t = today()
  const rec = useMemo(() => records(data, t), [data, t])
  const badges = useMemo(() => achievements(data, t), [data, t])
  const challenges = alive(data.challenges).filter((c) => !c.abandoned)
  const active = challenges.map((c) => ({ c, p: challengeProgress(data, c, t) }))
  const running = active.filter((x) => !x.c.completedAt && !x.c.failedAt)
  const templates = challengeTemplates(data, t).filter((tp) => !running.some((r) => r.c.title === tp.title))
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(t), i))
  const firstUse = alive(data.accounts).map((a) => a.createdAt.slice(0, 10)).sort()[0] ?? t
  const nsdWeek = new Set(noSpendDays(data, week[0], week[6]).filter((d) => d >= firstUse))

  // Clôture automatique des défis (réussis / échoués) + célébration
  useEffect(() => {
    for (const { c, p } of running) {
      if (p.status === 'done') {
        upsert('challenges', { ...c, completedAt: new Date().toISOString() })
        setCelebrate({ title: 'Défi réussi !', subtitle: c.title })
      } else if (p.status === 'failed') upsert('challenges', { ...c, failedAt: new Date().toISOString() })
    }
  }, [running.map((r) => r.p.status).join()])

  if (!data.settings.gamification) {
    return (
      <Page title="Défis" back>
        <SpaceLinks space="epargne" />
        <Card className="space-y-3 text-center">
          <Icon name="Trophy" size={32} className="mx-auto text-accent" />
          <p className="text-[15px] font-semibold">La gamification est désactivée</p>
          <p className="text-[13.5px] text-muted">Défis, records et badges sont facultatifs. Réactive-les quand tu veux.</p>
          <Toggle checked={false} onChange={() => updateSettings({ gamification: true })} label="Activer les défis" />
        </Card>
      </Page>
    )
  }

  return (
    <Page title="Défis" back subtitle="Des habitudes solides, sans pression">
      <div className="grid grid-cols-2 gap-3">
        <Card className="!p-3.5">
          <div className="flex items-center gap-2 text-[12px] text-muted"><Icon name="Flame" size={15} className="text-warn" />Série sans dépense</div>
          <p className="num mt-1 text-[26px] font-bold">{rec.streak.streak} <span className="text-[14px] font-medium text-muted">jour{rec.streak.streak > 1 ? 's' : ''}</span></p>
          <p className="text-[11.5px] text-muted">Record : {rec.streak.best} jour{rec.streak.best > 1 ? 's' : ''}</p>
        </Card>
        <Card className="!p-3.5">
          <div className="flex items-center gap-2 text-[12px] text-muted"><Icon name="Crown" size={15} className="text-accent" />Meilleur mois d’épargne</div>
          {rec.bestSaving && rec.bestSaving.saved > 0 ? <><Money value={rec.bestSaving.saved} className="mt-1 block text-[22px] font-bold" /><p className="text-[11.5px] text-muted">{capitalize(monthName(rec.bestSaving.mk))}</p></> : <p className="mt-2 text-[13px] text-muted">À toi de l’établir !</p>}
        </Card>
      </div>

      <Card className="mt-3">
        <p className="mb-3 text-[13px] font-semibold text-muted">Cette semaine</p>
        <div className="flex justify-between">
          {week.map((d) => {
            const past = d < t
            const ok = nsdWeek.has(d) && past
            return (
              <div key={d} className="flex flex-col items-center gap-1.5">
                <span className="text-[11px] text-muted">{['L', 'M', 'M', 'J', 'V', 'S', 'D'][week.indexOf(d)]}</span>
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className={cx('grid h-9 w-9 place-items-center rounded-full text-[12px] font-bold', ok ? 'bg-good text-white' : d === t ? 'ring-2 ring-accent' : past ? 'bg-surface-2 text-muted' : 'bg-surface-2/50 text-faint')}>
                  {ok ? <Icon name="Leaf" size={16} /> : Number(d.slice(8))}
                </motion.span>
              </div>
            )
          })}
        </div>
        <p className="mt-3 text-[12px] text-muted">🌿 = journée sans dépense (hors prélèvements automatiques).</p>
      </Card>

      <SectionTitle>Défis en cours</SectionTitle>
      {running.length === 0 && <Card><p className="text-[14px] text-muted">Aucun défi en cours. Choisis-en un ci-dessous !</p></Card>}
      <div className="space-y-2.5">
        {running.map(({ c, p }, i) => (
          <Card key={c.id} delay={i * 0.04}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-[15px] font-semibold">{c.title}</p><p className="text-[12.5px] text-muted">Jusqu’au {fmtDate(c.endDate, 'day')} · {p.label}</p></div>
              <button onClick={() => upsert('challenges', { ...c, abandoned: true })} className="text-[12px] text-faint">Abandonner</button>
            </div>
            <Progress className="mt-3" value={p.pct} color={c.type === 'spend_cap' && p.pct > 0.85 ? 'var(--warn)' : undefined} />
          </Card>
        ))}
      </div>

      <SectionTitle>Nouveaux défis</SectionTitle>
      <div className="space-y-2.5">
        {templates.map((tp, i) => (
          <Card key={tp.title} delay={i * 0.03} className="flex items-center gap-3 !p-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent"><Icon name={tp.icon} size={19} /></span>
            <div className="min-w-0 flex-1"><p className="text-[14.5px] font-semibold">{tp.title}</p><p className="text-[12.5px] leading-snug text-muted">{tp.description}</p></div>
            <Button size="sm" onClick={() => { const { icon, ...rest } = tp; upsert('challenges', rest as any); toast('Défi lancé, courage ! 💪') }}>Go</Button>
          </Card>
        ))}
      </div>

      <SectionTitle>Badges · {badges.filter((b) => b.unlocked).length}/{badges.length}</SectionTitle>
      <div className="grid grid-cols-3 gap-2.5">
        {badges.map((b, i) => (
          <Card key={b.id} delay={i * 0.02} className={cx('flex flex-col items-center !p-3 text-center', !b.unlocked && 'opacity-55')}>
            <span className={cx('grid h-12 w-12 place-items-center rounded-2xl', b.unlocked ? 'grad-hero text-white' : 'bg-surface-2 text-faint')}><Icon name={b.unlocked ? b.icon : 'Lock'} size={22} /></span>
            <p className="mt-2 text-[12.5px] font-semibold leading-tight">{b.title}</p>
            <p className="mt-0.5 text-[10.5px] leading-snug text-muted">{b.description}</p>
            {!b.unlocked && b.progress !== undefined && <Progress className="mt-2" value={b.progress} height={4} />}
          </Card>
        ))}
      </div>

      {challenges.some((c) => c.completedAt || c.failedAt) && (
        <>
          <SectionTitle>Historique</SectionTitle>
          <Card className="!py-1">
            {challenges.filter((c) => c.completedAt || c.failedAt).slice(-10).reverse().map((c) => (
              <div key={c.id} className="flex items-center justify-between border-b border-line py-2.5 text-[14px] last:border-0"><span>{c.title}</span>{c.completedAt ? <Badge tone="good">Réussi</Badge> : <Badge>Raté</Badge>}</div>
            ))}
          </Card>
        </>
      )}
    </Page>
  )
}
