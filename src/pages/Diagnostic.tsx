// Centre de diagnostic : l'état réel de tes données, avec un bouton pour corriger chaque problème.
// Rien ne promet une absence totale d'erreur : on montre ce qui est vérifiable.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import { syncInfo, syncNow } from '../lib/sync'
import { backupStatus, runDailyBackup } from '../lib/backups'
import { retryPendingUploads } from '../lib/receipts'
import { projection, reliability, todayAllowance } from '../lib/copilot'
import { alive, monthOverview } from '../lib/finance'
import { supabase } from '../lib/supabase'
import { isDemo } from '../lib/demo'
import { fmt, fmtDate, monthEnd, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Button, Card, Page, SectionTitle, cx } from '../components/ui'
import { BackupsSheet } from '../components/Backups'
import { ReconcileSheet } from '../components/Copilot'

type Level = 'ok' | 'warn' | 'bad'
function Line({ level, title, text, action }: { level: Level; title: string; text: string; action?: React.ReactNode }) {
  const color = level === 'ok' ? 'text-good' : level === 'warn' ? 'text-warn' : 'text-bad'
  return (
    <div className="flex gap-3 py-2.5">
      <Icon name={level === 'ok' ? 'CircleCheck' : 'TriangleAlert'} size={18} className={cx('mt-0.5 shrink-0', color)} />
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold">{title}</p>
        <p className="text-[12.5px] leading-snug text-muted">{text}</p>
        {action && <div className="mt-2">{action}</div>}
      </div>
    </div>
  )
}

const ago = (d?: string) => !d ? 'jamais' : d.slice(0, 10) === today() ? 'aujourd’hui' : `le ${fmtDate(d.slice(0, 10), 'day')}`

export default function Diagnostic() {
  const data = useData()
  const nav = useNavigate()
  const { sync, userEmail, toast } = useStore()
  const [, refresh] = useState(0)
  const [backups, setBackups] = useState(false)
  const [reconcile, setReconcile] = useState(false)
  const [quota, setQuota] = useState<number | null | undefined>(undefined)
  const [storage, setStorage] = useState<{ used: number; quota: number; persisted: boolean } | null>(null)
  const t = today()

  useEffect(() => {
    void (async () => {
      const est = await navigator.storage?.estimate?.().catch(() => null)
      const persisted = await navigator.storage?.persisted?.().catch(() => false)
      if (est) setStorage({ used: est.usage ?? 0, quota: est.quota ?? 0, persisted: Boolean(persisted) })
      if (supabase && userEmail) {
        const { data: s } = await supabase.auth.getSession()
        const uid = s.session?.user.id
        if (!uid) return setQuota(null)
        const { data: row, error } = await supabase.from('ai_usage').select('count').eq('user_id', uid).eq('day', new Date().toISOString().slice(0, 10)).maybeSingle()
        setQuota(error ? null : 40 - (row?.count ?? 0))
      } else setQuota(null)
    })()
  }, [userEmail])

  const rel = useMemo(() => reliability(data, t), [data, t])
  const checks = useMemo(() => {
    const issues: string[] = []
    const accIds = new Set(alive(data.accounts).map((a) => a.id))
    const orphans = alive(data.transactions).filter((x) => !accIds.has(x.accountId))
    if (orphans.length) issues.push(`${orphans.length} opération(s) liée(s) à un compte supprimé`)
    const bad = alive(data.transactions).filter((x) => !Number.isFinite(x.amount) || x.amount < 0)
    if (bad.length) issues.push(`${bad.length} montant(s) invalide(s)`)
    // Le même moteur doit donner le même chiffre : prévision de fin de mois = projection au dernier jour
    const ov = monthOverview(data, t)
    const p = projection(data, t, 40)
    const end = p.series.find((x) => x.date === monthEnd(t))
    const gap = end ? Math.abs(end.value + p.reserved - ov.forecastEnd) : 0
    if (gap > 1) issues.push(`Écart de ${fmt(gap)} entre la prévision de fin de mois et la projection`)
    const a = todayAllowance(data, t)
    return { issues, allowance: a }
  }, [data, t])

  const st = backupStatus()
  const pending = (() => { try { return (JSON.parse(localStorage.getItem('pecule-receipts-pending') || '[]') as string[]).length } catch { return 0 } })()
  const stale = rel.perAccount.filter((p) => p.age > 7)
  const syncLevel: Level = !userEmail ? 'warn' : sync === 'error' || sync === 'conflict' ? 'bad' : sync === 'offline' ? 'warn' : 'ok'

  return (
    <Page title="Diagnostic" back subtitle="L’état réel de tes données, vérifié sur cet appareil">
      {isDemo() && <Card className="mb-3 !p-3.5 text-[13.5px]"><b>Mode démonstration actif</b> : les vérifications portent sur les données d’exemple.</Card>}
      <SectionTitle>Données</SectionTitle>
      <Card className="divide-y divide-line !py-1">
        <Line level={syncLevel} title="Synchronisation"
          text={!userEmail ? 'Mode local : tes données ne sont que sur cet appareil. Connecte-toi pour les sauvegarder dans ton compte.'
            : sync === 'conflict' ? 'En pause : les données de l’appareil appartiennent à un autre compte.'
            : sync === 'error' ? `Dernière tentative échouée${syncInfo.lastError ? ` (${syncInfo.lastError})` : ''}.`
            : `Dernière réussite : ${syncInfo.lastOk ? new Date(syncInfo.lastOk).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'pas encore depuis l’ouverture'}.`}
          action={!userEmail ? <Button size="sm" variant="secondary" icon="LogIn" onClick={() => nav('/cloud')}>Me connecter</Button>
            : <Button size="sm" variant="secondary" icon="RefreshCw" loading={sync === 'syncing'} onClick={async () => { const ok = await syncNow(); toast(ok ? 'Synchronisé' : 'Synchronisation impossible', ok ? 'success' : 'error'); refresh((n) => n + 1) }}>Synchroniser</Button>} />
        <Line level={st.localDay === t ? 'ok' : 'warn'} title="Sauvegardes"
          text={`Sur l’appareil : ${ago(st.localDay)}. Dans le compte : ${userEmail ? ago(st.cloudDay) : 'non connecté'}${st.cloudError ? ' (dernier essai échoué)' : ''}.`}
          action={<div className="flex gap-2"><Button size="sm" variant="secondary" icon="Save" onClick={async () => { await runDailyBackup(data, true); toast('Sauvegarde faite'); refresh((n) => n + 1) }}>Sauvegarder</Button><Button size="sm" variant="ghost" onClick={() => setBackups(true)}>Voir</Button></div>} />
        <Line level={pending ? 'warn' : 'ok'} title="Photos de justificatifs"
          text={pending ? `${pending} photo(s) prise(s) hors connexion pas encore envoyée(s) dans ton compte.` : 'Toutes les photos sont à jour.'}
          action={pending ? <Button size="sm" variant="secondary" icon="Upload" onClick={async () => { await retryPendingUploads(); refresh((n) => n + 1) }}>Renvoyer</Button> : undefined} />
        {storage && <Line level={storage.persisted ? 'ok' : 'warn'} title="Stockage de l’appareil"
          text={`${(storage.used / 1e6).toFixed(1)} Mo utilisés. ${storage.persisted ? 'Protégé : l’iPhone ne l’effacera pas pour faire de la place.' : 'Non protégé : en cas de manque de place, l’iPhone pourrait l’effacer.'}`}
          action={!storage.persisted ? <Button size="sm" variant="secondary" icon="Shield" onClick={async () => { const ok = await navigator.storage?.persist?.().catch(() => false); toast(ok ? 'Stockage protégé' : 'Refusé par le navigateur : installe Pécule sur l’écran d’accueil', ok ? 'success' : 'error'); refresh((n) => n + 1) }}>Protéger</Button> : undefined} />}
      </Card>

      <SectionTitle>Chiffres</SectionTitle>
      <Card className="divide-y divide-line !py-1">
        <Line level={stale.length ? 'warn' : 'ok'} title="Pointage des comptes"
          text={rel.perAccount.length ? rel.perAccount.map((p) => `${p.name} : ${p.age >= 999 ? 'jamais' : p.age === 0 ? 'aujourd’hui' : `il y a ${p.age} j`}`).join(' · ') : 'Aucun compte courant.'}
          action={stale.length ? <Button size="sm" variant="secondary" icon="Scale" onClick={() => setReconcile(true)}>Pointer</Button> : undefined} />
        <Line level={checks.issues.length ? 'bad' : 'ok'} title="Cohérence des calculs"
          text={checks.issues.length ? checks.issues.join(' · ') : 'Accueil, prévisions et coach utilisent les mêmes chiffres.'} />
        <Line level={checks.allowance.limitedBy === 'cash' ? 'warn' : 'ok'} title="Disponible du jour"
          text={`${fmt(checks.allowance.allowance)} aujourd’hui. Budget : ${fmt(checks.allowance.budgetPerDay)}/jour · trésorerie : ${fmt(checks.allowance.cashPerDay)}/jour${checks.allowance.cash.reserved ? ` · ${fmt(checks.allowance.cash.reserved)} réservés dans tes coffres` : ''}.`} />
      </Card>

      <SectionTitle>IA</SectionTitle>
      <Card className="!py-1">
        <Line level={quota === 0 ? 'warn' : 'ok'} title="Questions et scans IA"
          text={quota === undefined ? 'Vérification…' : quota === null ? 'Disponible une fois connecté. Le coach local fonctionne toujours, sans limite.' : `${Math.max(0, quota)} sur 40 restants aujourd’hui (coach et scan des tickets réunis).`} />
      </Card>
      <p className="mt-3 px-1 text-[12px] leading-relaxed text-faint">Ces vérifications portent sur ce que l’app peut contrôler. Pour être sûr de tes soldes, pointe régulièrement tes comptes avec ta banque.</p>
      <BackupsSheet open={backups} onClose={() => { setBackups(false); refresh((n) => n + 1) }} />
      <ReconcileSheet open={reconcile} onClose={() => setReconcile(false)} />
    </Page>
  )
}
