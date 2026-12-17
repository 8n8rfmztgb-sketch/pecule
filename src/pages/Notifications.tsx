import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import type { NotificationPrefs, NotificationType } from '../lib/types'
import { disablePush, enablePush, getPushStatus, isIOS, runLocalAlerts, sendTestPush, type PushStatus } from '../lib/push'
import { capitalize, fmtDate, relDay } from '../lib/utils'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Empty, Field, Page, Range, Segmented, SectionTitle, Sheet, Toggle, cx } from '../components/ui'

export const NOTIF_LABELS: Record<NotificationType, { label: string; icon: string }> = {
  bill_upcoming: { label: 'Prélèvement à venir', icon: 'CalendarClock' },
  budget_over: { label: 'Dépassement de budget', icon: 'TriangleAlert' },
  budget_risk: { label: 'Risque de dépassement', icon: 'Gauge' },
  low_balance: { label: 'Solde faible', icon: 'Wallet' },
  income_expected: { label: 'Revenu attendu', icon: 'HandCoins' },
  unusual_expense: { label: 'Dépense inhabituelle', icon: 'Radar' },
  subscription_renewal: { label: 'Abonnement à renouveler', icon: 'Repeat' },
  log_reminder: { label: 'Rappel de saisie des dépenses', icon: 'NotebookPen' },
  save_reminder: { label: 'Rappel d’épargne', icon: 'PiggyBank' },
  goal_reached: { label: 'Objectif atteint', icon: 'Trophy' },
  weekly_report: { label: 'Bilan hebdomadaire', icon: 'CalendarDays' },
  monthly_report: { label: 'Bilan mensuel', icon: 'BarChart3' },
  advice: { label: 'Conseil personnalisé', icon: 'Sparkles' },
  iou_reminder: { label: 'Remboursement à venir', icon: 'HandCoins' },
  key_date: { label: 'Date clé', icon: 'CalendarDays' },
  reconcile: { label: 'Pointage avec la banque', icon: 'ShieldCheck' },
  wish_ready: { label: 'Liste d’envies', icon: 'Star' },
}

export default function Notifications() {
  const data = useData()
  const nav = useNavigate()
  const { markNotificationsRead, remove } = useStore.getState()
  const [settings, setSettings] = useState(false)
  const list = data.notifications.filter((n) => !n.deleted).sort((a, b) => b.date.localeCompare(a.date))
  useEffect(() => { void runLocalAlerts(); const t = setTimeout(markNotificationsRead, 1500); return () => clearTimeout(t) }, [])

  return (
    <Page title="Notifications" back right={<button onClick={() => setSettings(true)} aria-label="Réglages des notifications" className="press glass grid h-10 w-10 place-items-center rounded-full"><Icon name="Settings" size={19} /></button>}>
      <PushCard />
      <SectionTitle>Historique</SectionTitle>
      {list.length === 0 ? <Empty icon="Bell" title="Aucune notification" text="Tes alertes, rappels et bilans apparaîtront ici." /> : (
        <div className="space-y-2">
          {list.slice(0, 150).map((n, i) => {
            const meta = NOTIF_LABELS[n.type] ?? { icon: 'Bell', label: '' }
            return (
              <Card key={n.id} delay={Math.min(i, 10) * 0.02} onClick={() => n.url && nav(n.url.replace(/^\/\?/, '/?'))} className="!p-3.5">
                <div className="flex gap-3">
                  <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-xl', n.type === 'budget_over' || n.type === 'low_balance' ? 'bg-bad/15 text-bad' : n.type === 'goal_reached' ? 'bg-good/15 text-good' : 'bg-accent/15 text-accent')}><Icon name={meta.icon} size={17} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><p className="truncate text-[14.5px] font-semibold">{n.title}</p>{!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />}</div>
                    <p className="text-[13px] leading-snug text-muted">{n.body}</p>
                    <p className="mt-1 text-[11px] text-faint">{capitalize(relDay(n.date.slice(0, 10)))} · {new Date(n.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}{n.pushed ? ' · push' : ''}</p>
                  </div>
                  <button aria-label="Supprimer" onClick={(e) => { e.stopPropagation(); remove('notifications', n.id) }} className="self-start text-faint"><Icon name="X" size={16} /></button>
                </div>
              </Card>
            )
          })}
        </div>
      )}
      <NotifSettings open={settings} onClose={() => setSettings(false)} />
    </Page>
  )
}

const STATUS_TEXT: Record<PushStatus, { title: string; text: string; tone: 'good' | 'warn' | 'bad' | 'neutral' }> = {
  subscribed: { title: 'Notifications push actives', text: 'Tu recevras les alertes même application fermée.', tone: 'good' },
  default: { title: 'Activer les notifications', text: 'Reçois tes alertes même lorsque l’application est fermée.', tone: 'neutral' },
  denied: { title: 'Notifications refusées', text: 'Autorise-les dans Réglages iOS › Notifications › Pécule.', tone: 'bad' },
  'needs-install': { title: 'Installe d’abord l’application', text: 'Sur iPhone, les notifications ne fonctionnent qu’une fois Pécule ajouté à l’écran d’accueil (iOS 16.4 ou plus récent).', tone: 'warn' },
  'needs-login': { title: 'Connexion requise', text: 'Les notifications push sont envoyées par le serveur : connecte-toi à ton compte Pécule.', tone: 'warn' },
  'not-configured': { title: 'Serveur de notifications non configuré', text: 'Les alertes s’affichent dans l’application. Pour le push, configure Supabase et les clés VAPID (voir le guide de déploiement).', tone: 'warn' },
  unsupported: { title: 'Non pris en charge', text: 'Ce navigateur ne prend pas en charge les notifications push.', tone: 'bad' },
}

function PushCard() {
  const toast = useStore((s) => s.toast)
  const nav = useNavigate()
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(false)
  useEffect(() => { getPushStatus().then(setStatus).catch(() => setStatus('unsupported')) }, [])
  if (!status) return <Card className="h-24 animate-pulse">{null}</Card>
  const s = STATUS_TEXT[status]
  return (
    <Card>
      <div className="flex gap-3">
        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', s.tone === 'good' ? 'bg-good/15 text-good' : s.tone === 'bad' ? 'bg-bad/15 text-bad' : s.tone === 'warn' ? 'bg-warn/15 text-warn' : 'grad-accent text-white')}><Icon name={status === 'subscribed' ? 'BellRing' : 'Bell'} size={19} /></span>
        <div className="flex-1"><p className="text-[15px] font-semibold">{s.title}</p><p className="text-[13px] leading-snug text-muted">{s.text}</p></div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {status === 'default' && <Button size="sm" loading={busy} icon="BellRing" onClick={async () => { setBusy(true); try { const r = await enablePush(); setStatus(r); if (r === 'subscribed') toast('Notifications activées') } catch (e) { toast('Échec de l’activation', 'error') } finally { setBusy(false) } }}>Activer</Button>}
        {status === 'subscribed' && <>
          <Button size="sm" variant="secondary" loading={busy} icon="Send" onClick={async () => { setBusy(true); try { await sendTestPush(); toast('Notification de test envoyée') } catch (e) { toast(e instanceof Error ? e.message : 'Échec de l’envoi du test', 'error') } finally { setBusy(false) } }}>Tester</Button>
          <Button size="sm" variant="secondary" icon="BellOff" onClick={async () => { await disablePush(); setStatus('default') }}>Désactiver</Button>
        </>}
        {status === 'needs-login' && <Button size="sm" icon="LogIn" onClick={() => nav('/cloud')}>Se connecter</Button>}
        {(status === 'needs-install' || isIOS()) && <Button size="sm" variant="secondary" icon="CircleHelp" onClick={() => setHelp(true)}>Fonctionnement sur iPhone</Button>}
      </div>
      <Sheet open={help} onClose={() => setHelp(false)} title="Notifications sur iPhone">
        <div className="space-y-3 py-2 text-[14px] leading-relaxed">
          <ol className="list-decimal space-y-2 pl-5">
            <li>Ouvre Pécule dans <b>Safari</b>.</li>
            <li>Touche <b>Partager</b> <Icon name="Upload" size={14} className="inline" /> puis <b>Sur l’écran d’accueil</b>.</li>
            <li>Lance Pécule depuis son icône, connecte-toi, puis active les notifications ici.</li>
          </ol>
          <p className="font-semibold">Limitations à connaître</p>
          <ul className="list-disc space-y-1.5 pl-5 text-muted">
            <li>iOS 16.4 minimum ; le push ne fonctionne pas dans Safari sans installation.</li>
            <li>Les notifications sont calculées par une tâche serveur exécutée une fois par heure : un rappel peut donc arriver jusqu’à une heure après l’heure choisie.</li>
            <li>Le mode Concentration ou Économie d’énergie peut retarder ou masquer les notifications.</li>
            <li>Si tu supprimes l’icône de l’écran d’accueil, l’abonnement aux notifications est perdu.</li>
            <li>Pas de pastille numérique sur l’icône ni de notification « programmée » hors ligne : iOS ne le permet pas aux applications web.</li>
          </ul>
        </div>
      </Sheet>
    </Card>
  )
}

function NotifSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const update = useStore((s) => s.updateSettings)
  const p = data.settings.notif
  const set = (patch: Partial<NotificationPrefs>) => update({ notif: { ...p, ...patch } })
  const hour = (h: number) => `${String(h).padStart(2, '0')} h`
  return (
    <Sheet open={open} onClose={onClose} title="Réglages des notifications" full>
      <div className="space-y-5 py-2">
        <Card className="space-y-3 !p-3.5">
          {(Object.keys(NOTIF_LABELS) as NotificationType[]).map((k) => (
            <div key={k} className="flex items-center gap-3">
              <Icon name={NOTIF_LABELS[k].icon} size={17} className="text-muted" />
              <div className="flex-1"><Toggle checked={p.enabled[k] !== false} onChange={(v) => set({ enabled: { ...p.enabled, [k]: v } })} label={NOTIF_LABELS[k].label} /></div>
            </div>
          ))}
        </Card>
        <Toggle checked={Boolean(p.discreet)} onChange={(v) => set({ discreet: v })} label="Notifications discrètes" desc="Sur l’écran verrouillé : « Tu as une nouvelle alerte », sans montant ni nom. Le détail reste dans l’app." />
        <Field label={`Heures calmes : de ${hour(p.quietStart)} à ${hour(p.quietEnd)}`} hint="Aucune notification pendant cette plage.">
          <div className="space-y-3 px-1 pt-1">
            <Range value={p.quietStart} min={18} max={23} onChange={(v) => set({ quietStart: v })} />
            <Range value={p.quietEnd} min={5} max={11} onChange={(v) => set({ quietEnd: v })} />
          </div>
        </Field>
        <Field label={`Heure des rappels et bilans : ${hour(p.reminderHour)}`}><div className="px-1 pt-1"><Range value={p.reminderHour} min={8} max={22} onChange={(v) => set({ reminderHour: v })} /></div></Field>
        <Field label="Rappel de saisie des dépenses">
          <Segmented value={p.logReminderFrequency} onChange={(v) => set({ logReminderFrequency: v })} options={[{ value: 'daily', label: 'Chaque jour' }, { value: 'every2days', label: '1 jour / 2' }, { value: 'weekly', label: 'Hebdo' }, { value: 'off', label: 'Jamais' }]} />
        </Field>
        <Field label={`Prévenir ${p.billDaysBefore} jour(s) avant un prélèvement`}><div className="px-1 pt-1"><Range value={p.billDaysBefore} min={0} max={7} onChange={(v) => set({ billDaysBefore: v })} /></div></Field>
        <Field label={`Alerte budget à ${Math.round(p.budgetWarnPct * 100)} % consommé`}><div className="px-1 pt-1"><Range value={Math.round(p.budgetWarnPct * 100)} min={50} max={95} step={5} onChange={(v) => set({ budgetWarnPct: v / 100 })} /></div></Field>
        <Field label={`Seuil de solde faible : ${p.lowBalanceThreshold} €`}><div className="px-1 pt-1"><Range value={p.lowBalanceThreshold} min={0} max={500} step={10} onChange={(v) => set({ lowBalanceThreshold: v })} /></div></Field>
        <Field label={`Dépense inhabituelle : ${String(p.unusualFactor).replace('.', ',')}× la dépense habituelle`}><div className="px-1 pt-1"><Range value={p.unusualFactor} min={1.5} max={5} step={0.5} onChange={(v) => set({ unusualFactor: v })} /></div></Field>
        <Field label="Jour du bilan hebdomadaire">
          <select className="field" value={p.weeklyReportDay} onChange={(e) => set({ weeklyReportDay: Number(e.target.value) })}>
            {['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'].map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </Field>
      </div>
    </Sheet>
  )
}

export { Badge, fmtDate }
