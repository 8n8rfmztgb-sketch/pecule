import { signOutClean } from '../lib/push'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useData, useStore } from '../lib/store'
import type { Accent, AppData, AppStyle } from '../lib/types'
import { inspectBackup, migrate } from '../lib/merge'
import { decryptExport, encryptExport, isEncryptedExport } from '../lib/vault-file'
import { exportTransactionsCsv } from '../lib/csv'
import { supabase } from '../lib/supabase'
import { fmt, fmtDate, parseAmount, sha256, today } from '../lib/utils'
import { Icon } from '../components/icons'
import { Button, Card, Field, Page, Range, Row, SectionTitle, Segmented, Sheet, Toggle, cx, useConfirm } from '../components/ui'
import { PinPad } from '../components/LockScreen'
import { biometricAvailable, biometricEnabled, disableBiometric, enableBiometric, hashPin } from '../lib/lock'
import { BackupsSheet } from '../components/Backups'
import { abandonDemo, enterDemo, exitDemo, isDemo } from '../lib/demo'
import { buildRestored, runDailyBackup } from '../lib/backups'

const ACCENTS: Array<{ v: Accent; l: string; c: [string, string] }> = [
  { v: 'indigo', l: 'Indigo', c: ['#7c80ff', '#a78bfa'] },
  { v: 'emeraude', l: 'Émeraude', c: ['#10b981', '#14b8a6'] },
  { v: 'ocean', l: 'Océan', c: ['#0ea5e9', '#6366f1'] },
  { v: 'corail', l: 'Corail', c: ['#f4645a', '#f59e0b'] },
  { v: 'ambre', l: 'Ambre', c: ['#e59a0b', '#f97316'] },
  { v: 'rose', l: 'Rose', c: ['#ec4899', '#a855f7'] },
]

const STYLES: Array<{ v: AppStyle; l: string; d: string; bg: string; card: string; ink: string; acc: string; border?: string }> = [
  { v: 'aurore', l: 'Aurore', d: 'Verre et dégradés, clair ou sombre', bg: '#0a0b10', card: '#1b1d28', ink: '#f4f5fa', acc: '#7c80ff' },
  { v: 'minimal', l: 'Clair minimal', d: 'Blanc, noir, une touche de bleu', bg: '#ffffff', card: '#f3f3f3', ink: '#0a0a0a', acc: '#2f5bff' },
  { v: 'brutal', l: 'Néo-brutal pop', d: 'Jaune vif, bordures épaisses', bg: '#ffe14d', card: '#ffffff', ink: '#000000', acc: '#ff5fa2', border: '2px solid #000' },
  { v: 'emeraude', l: 'Émeraude premium', d: 'Vert profond et menthe', bg: '#05201a', card: '#0d3a2f', ink: '#eaf7f1', acc: '#5ef0b5' },
  { v: 'pastel', l: 'Pastel ludique', d: 'Lavande, pêche, tout en rondeurs', bg: '#f1ecff', card: '#ffffff', ink: '#2a2346', acc: '#ffa37a' },
]

export function download(name: string, content: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export default function SettingsPage() {
  const data = useData()
  const nav = useNavigate()
  const { updateSettings, replaceData, toast, wipeLocal } = useStore.getState()
  const userEmail = useStore((s) => s.userEmail)
  const s = data.settings
  const [confirm, node] = useConfirm()
  const [profile, setProfile] = useState(false)
  const [pinMode, setPinMode] = useState<null | 'set' | 'confirm'>(null)
  const [firstPin, setFirstPin] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const [backups, setBackups] = useState(false)
  const [bio, setBio] = useState(biometricEnabled())
  const [bioOk, setBioOk] = useState(false)
  useEffect(() => { void biometricAvailable().then(setBioOk) }, [])

  const exportJson = () => {
    download(`pecule-sauvegarde-${today()}.json`, JSON.stringify({ app: 'Pécule', exportedAt: new Date().toISOString(), data }, null, 2), 'application/json')
    toast('Sauvegarde téléchargée')
  }
  const [pw, setPw] = useState<null | { mode: 'export' } | { mode: 'import'; obj: any }>(null)
  const [pwVal, setPwVal] = useState('')
  const [pwVal2, setPwVal2] = useState('')
  const submitPw = async () => {
    if (!pw) return
    if (pw.mode === 'export') {
      if (pwVal.length < 8) return toast('8 caractères minimum', 'error')
      if (pwVal !== pwVal2) return toast('Les deux mots de passe sont différents', 'error')
      const file = await encryptExport(JSON.stringify({ app: 'Pécule', exportedAt: new Date().toISOString(), data }), pwVal)
      download(`pecule-sauvegarde-protegee-${today()}.json`, file, 'application/json')
      toast('Sauvegarde protégée téléchargée')
    } else {
      try { const obj = await decryptExport(pw.obj, pwVal); setPw(null); setPwVal(''); await restoreObj(obj); return } catch (e) { return toast(e instanceof Error ? e.message : 'Fichier illisible', 'error') }
    }
    setPw(null); setPwVal(''); setPwVal2('')
  }
  const restore = async (f?: File) => {
    if (!f) return
    try {
      if (f.size > 25_000_000) return toast('Fichier trop lourd pour une sauvegarde Pécule', 'error')
      const obj = JSON.parse(await f.text())
      if (isEncryptedExport(obj)) { setPwVal(''); setPw({ mode: 'import', obj }); return }
      await restoreObj(obj)
    } catch { toast('Fichier illisible', 'error') }
    finally { if (fileRef.current) fileRef.current.value = '' }
  }
  const restoreObj = async (obj: any) => {
    try {
      const d: AppData = obj?.data && typeof obj.data === 'object' && !Array.isArray(obj.data) ? obj.data : obj
      const check = inspectBackup(d)
      if (!check.ok) return toast(`Fichier refusé : ${check.errors[0]}`, 'error')
      const { summary: sm } = check
      const period = sm.from ? ` du ${fmtDate(sm.from, 'day')} au ${fmtDate(sm.to!, 'day')}` : ''
      if (!(await confirm({ title: 'Restaurer cette sauvegarde ?', text: `Elle contient ${sm.accounts} compte(s) et ${sm.transactions} opération(s)${period}. Tes données actuelles seront remplacées ; une copie est faite juste avant, et tu pourras revenir en arrière dans « Sauvegardes automatiques ».`, confirm: 'Restaurer', danger: true }))) return
      const cur = useStore.getState().data!
      await runDailyBackup(cur, true)
      const { set } = await import('idb-keyval')
      await set(`backup:avant-restauration:${cur.ownerId ?? 'local'}`, cur).catch(() => {})
      // Fichier choisi par toi : il peut venir d'un autre compte, il devient celui de ce compte.
      // Les éléments restaurés reprennent une date récente pour l'emporter à la synchronisation.
      const r = buildRestored(cur, migrate({ ...d, ownerId: undefined, settings: { ...d.settings, onboarded: true } }))
      replaceData(r)
      toast('Sauvegarde restaurée')
    } catch { toast('Fichier illisible', 'error') }
  }
  const toggleDemo = async () => {
    if (!isDemo()) {
      try { await enterDemo(); toast('Mode démonstration : rien n’est enregistré dans ton compte') } catch (e) { toast(e instanceof Error ? e.message : 'Démonstration impossible', 'error') }
      return
    }
    if (await exitDemo()) return toast('Tes données sont de retour')
    if (await confirm({ title: 'Copie de tes données introuvable', text: 'Les données mises de côté avant la démonstration ne sont plus sur cet appareil. Rien de la démonstration n’a été envoyé à ton compte. Tu peux effacer la démonstration : si tu as un compte, tes données reviendront à la reconnexion ; sinon, restaure ensuite une sauvegarde.', confirm: 'Effacer la démonstration', danger: true })) {
      await abandonDemo(); location.reload()
    }
  }
  const wipe = async () => {
    if (!(await confirm({ title: 'Effacer les données de cet appareil ?', text: userEmail ? 'Tes données restent sauvegardées dans ton compte et reviendront à la prochaine connexion.' : 'Sans sauvegarde, elles seront définitivement perdues. Exporte-les d’abord.', confirm: 'Effacer', danger: true }))) return
    await signOutClean()
    await wipeLocal()
    location.reload()
  }

  return (
    <Page title="Réglages" back>
      {node}
      <SectionTitle>Profil</SectionTitle>
      <Card className="!py-1">
        <Row icon="User" color="var(--accent)" title={s.firstName || 'Ton profil'} subtitle={`${s.age ?? '—'} ans · ${s.livingSituation === 'parents' ? 'chez tes parents' : s.livingSituation}`} chevron onClick={() => setProfile(true)} />
      </Card>

      <SectionTitle>Style de l’application</SectionTitle>
      <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
        {STYLES.map((st) => (
          <button key={st.v} onClick={() => updateSettings({ style: st.v })} aria-pressed={(s.style ?? 'aurore') === st.v} className={cx('press w-[128px] shrink-0 rounded-[20px] p-2 text-left ring-2 transition', (s.style ?? 'aurore') === st.v ? 'ring-accent' : 'ring-transparent')}>
            <div className="flex h-[150px] flex-col gap-1.5 rounded-2xl p-2.5" style={{ background: st.bg, border: st.border }}>
              <div className="h-12 rounded-xl p-2" style={{ background: st.v === 'minimal' ? '#0a0a0a' : st.v === 'brutal' ? '#000' : st.acc, opacity: st.v === 'aurore' ? 0.9 : 1 }}><div className="h-2 w-10 rounded bg-white/70" /><div className="mt-1.5 h-3 w-16 rounded bg-white" /></div>
              <div className="grid grid-cols-2 gap-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className="h-8 rounded-lg" style={{ background: i === 3 ? st.acc : st.card, border: st.border }} />)}</div>
              <div className="mt-auto h-5 rounded-full" style={{ background: st.card, border: st.border }} />
            </div>
            <p className="mt-2 px-1 text-[13px] font-semibold leading-tight">{st.l}</p>
            <p className="px-1 text-[11px] leading-snug text-muted">{st.d}</p>
          </button>
        ))}
      </div>

      <SectionTitle>Apparence</SectionTitle>
      <Card className="space-y-4">
        {(s.style ?? 'aurore') !== 'aurore' && <p className="text-[12.5px] text-muted">Le thème clair/sombre et la couleur d’accent s’appliquent au style Aurore.</p>}
        <Segmented value={s.theme} onChange={(v) => updateSettings({ theme: v })} options={[{ value: 'light', label: 'Clair' }, { value: 'dark', label: 'Sombre' }, { value: 'system', label: 'Auto' }]} />
        <div className="grid grid-cols-6 gap-2">
          {ACCENTS.map((a) => (
            <button key={a.v} aria-label={a.l} onClick={() => updateSettings({ accent: a.v })} className="flex flex-col items-center gap-1">
              <span className={cx('h-10 w-10 rounded-full ring-offset-2 ring-offset-[var(--surface-solid)] transition', s.accent === a.v && 'ring-2 ring-ink')} style={{ background: `linear-gradient(135deg, ${a.c[0]}, ${a.c[1]})` }} />
              <span className="text-[10.5px] text-muted">{a.l}</span>
            </button>
          ))}
        </div>
        <Toggle checked={Boolean(s.essential)} onChange={(v) => updateSettings({ essential: v })} label="Accueil essentiel" desc="Seulement le solde, le disponible du jour, les échéances et les dernières opérations" />
        <Toggle checked={s.haptics} onChange={(v) => updateSettings({ haptics: v })} label="Retours haptiques" desc="Vibrations légères (Android ; non prises en charge par Safari iOS)" />
        <Toggle checked={s.gamification} onChange={(v) => updateSettings({ gamification: v })} label="Défis et récompenses" desc="Gamification facultative" />
        <Toggle checked={!s.orb?.hidden} onChange={(v) => updateSettings({ orb: { ...s.orb, hidden: !v } })} label="Bulle de l’assistant" desc="Fais-la glisser pour la coller à gauche ou à droite" />
        {!s.orb?.hidden && <Toggle checked={(s.orb?.mode ?? 'auto') === 'auto'} onChange={(v) => updateSettings({ orb: { ...s.orb, mode: v ? 'auto' : 'always' } })} label="Assistant discret" desc="Il apparaît seulement quand il a une info, puis repart" />}
        {!s.orb?.hidden && (s.orb?.mode ?? 'auto') === 'auto' && <Toggle checked={s.orb?.tab !== false} onChange={(v) => updateSettings({ orb: { ...s.orb, tab: v } })} label="Languette au bord de l’écran" desc="Touche-la pour faire sortir l’assistant quand tu veux" />}
        <div>
          <p className="mb-1.5 text-[13.5px] font-semibold">Ton de l’assistant</p>
          <Segmented value={s.coachTone ?? 'bienveillant'} onChange={(v) => updateSettings({ coachTone: v })} options={[{ value: 'bienveillant', label: 'Bienveillant' }, { value: 'pragmatique', label: 'Pragmatique' }, { value: 'exigeant', label: 'Exigeant' }]} />
        </div>
        <Toggle checked={s.timeCost} onChange={(v) => updateSettings({ timeCost: v })} label="Coût en temps des achats impulsifs" desc="Ex. « ≈ 2 jours d’allocation » sur les achats plaisir" />
      </Card>

      <SectionTitle>Sécurité et confidentialité</SectionTitle>
      <Card className="space-y-4">
        <Toggle checked={s.hideAmounts} onChange={(v) => updateSettings({ hideAmounts: v })} label="Mode discret" desc="Masque les montants (utile en public)" />
        <Toggle checked={Boolean(s.pinHash)} onChange={(v) => { if (v) setPinMode('set'); else { updateSettings({ pinHash: undefined }); disableBiometric(); setBio(false) } }} label="Code de verrouillage" desc="Code à 4 chiffres à l’ouverture de l’application" />
        {s.pinHash && bioOk && <Toggle checked={bio} onChange={async (v) => { if (v) { const ok = await enableBiometric(); setBio(ok); toast(ok ? 'Face ID activé sur cet appareil' : 'Face ID indisponible ici', ok ? 'success' : 'error') } else { disableBiometric(); setBio(false) } }} label="Déverrouiller avec Face ID" desc="Sur cet appareil. Le code reste utilisable en secours." />}
        {s.pinHash && <Button size="sm" variant="secondary" icon="Lock" onClick={() => useStore.getState().setLocked(true)}>Verrouiller maintenant</Button>}
      </Card>

      <SectionTitle>Compte et synchronisation</SectionTitle>
      <Card className="!py-1">
        <Row icon={userEmail ? 'Cloud' : 'CloudOff'} color={userEmail ? 'var(--good)' : 'var(--faint)'} title={userEmail ? 'Synchronisation active' : 'Mode local'} subtitle={userEmail || 'Connecte-toi pour sauvegarder et synchroniser'} chevron onClick={() => nav('/cloud')} />
      </Card>

      <SectionTitle>Personnalisation</SectionTitle>
      <Card className="!py-1">
        <Row icon="Layers" color="#a78bfa" title="Catégories" subtitle="Créer et modifier tes catégories" chevron onClick={() => nav('/categories')} />
        <Row icon="Zap" color="#fbbf24" title="Ajouts rapides" subtitle={`${s.quickAdds.length} raccourci(s) de dépense`} chevron onClick={() => nav('/categories?tab=rapides')} />
        <Row icon="Bell" color="var(--accent)" title="Notifications" subtitle="Types, horaires, seuils" chevron onClick={() => nav('/notifications')} />
      </Card>

      <SectionTitle>Mes règles</SectionTitle>
      <Card className="space-y-3">
        <p className="text-[12.5px] leading-snug text-muted">L’assistant te fait des propositions selon tes règles. Il ne fait jamais de virement à ta place.</p>
        <Toggle checked={Boolean(s.rules?.saveOnIncomePct)} onChange={(v) => updateSettings({ rules: { ...s.rules, saveOnIncomePct: v ? 10 : undefined } })} label="Épargner une part de chaque revenu" desc="Quand ton revenu arrive, l’assistant te propose de mettre ce pourcentage de côté." />
        {Boolean(s.rules?.saveOnIncomePct) && <Segmented value={String(s.rules?.saveOnIncomePct)} onChange={(v) => updateSettings({ rules: { ...s.rules, saveOnIncomePct: Number(v) } })} options={[{ value: '5', label: '5 %' }, { value: '10', label: '10 %' }, { value: '20', label: '20 %' }, { value: '30', label: '30 %' }]} />}
        <Toggle checked={Boolean(s.rules?.sundaySplit)} onChange={(v) => updateSettings({ rules: { ...s.rules, sundaySplit: v } })} label="Le dimanche, mettre un peu de côté" desc="Si ta semaine est dans les clous, l’assistant te propose un petit montant à épargner." />
        <Field label={`Alerte quand mon solde passe sous ${fmt(s.notif.lowBalanceThreshold, { decimals: false })}`}><Range min={0} max={1000} step={50} value={s.notif.lowBalanceThreshold} onChange={(v) => updateSettings({ notif: { ...s.notif, lowBalanceThreshold: v } })} /></Field>
      </Card>

      <SectionTitle>Mes données</SectionTitle>
      <Card className="!py-1">
        <Row icon="History" color="#a78bfa" title="Sauvegardes automatiques" subtitle="Une par jour d’ouverture, 7 gardées · revenir en arrière" chevron onClick={() => setBackups(true)} />
        <Row icon="Stethoscope" color="#34d399" title="Diagnostic" subtitle="Synchro, sauvegardes, pointage, quota IA" chevron onClick={() => nav('/diagnostic')} />
        <Row icon="Lock" color="var(--good)" title="Exporter une sauvegarde protégée" subtitle="Chiffrée par ton mot de passe : illisible sans lui" onClick={() => { setPwVal(''); setPwVal2(''); setPw({ mode: 'export' }) }} />
        <Row icon="Download" color="var(--good)" title="Exporter une sauvegarde complète" subtitle="Fichier JSON lisible, à garder en lieu sûr" onClick={exportJson} />
        <Row icon="Upload" color="#38bdf8" title="Restaurer une sauvegarde" onClick={() => fileRef.current?.click()} />
        <Row icon="FileUp" color="#fbbf24" title="Exporter les opérations (CSV)" subtitle="Compatible Excel / Numbers" onClick={() => download(`pecule-operations-${today()}.csv`, exportTransactionsCsv(data), 'text/csv;charset=utf-8')} />
        <Row icon="Sparkles" color="#f472b6" title={isDemo() ? 'Quitter le mode démonstration' : 'Mode démonstration'} subtitle={isDemo() ? 'Retrouver tes vraies données' : 'Montrer l’app avec des données d’exemple, sans toucher aux tiennes'} onClick={toggleDemo} />
        <Row icon="Trash2" color="var(--bad)" title="Effacer les données de cet appareil" onClick={wipe} />
      </Card>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => restore(e.target.files?.[0])} />

      <SectionTitle>Installer sur iPhone</SectionTitle>
      <Card className="space-y-2 text-[13.5px] leading-relaxed">
        <p>Dans <b>Safari</b> : bouton <b>Partager</b> <Icon name="Upload" size={13} className="inline" /> › <b>Sur l’écran d’accueil</b>. Pécule s’ouvre alors en plein écran, fonctionne hors connexion et peut recevoir des notifications.</p>
      </Card>

      <p className="py-8 text-center text-[12px] text-faint">Pécule 1.0 · Données stockées sur ton appareil{userEmail ? ' et dans ton espace Supabase privé' : ''}.<br />Les conseils sont indicatifs et ne remplacent pas un conseiller financier.</p>

      <ProfileSheet open={profile} onClose={() => setProfile(false)} />
      <Sheet open={pinMode !== null} onClose={() => setPinMode(null)}>
        <div className="py-6">
          <PinPad key={pinMode ?? ''} title={pinMode === 'confirm' ? 'Confirme ton code' : 'Choisis un code'} subtitle="4 chiffres"
            onComplete={async (pin) => {
              if (pinMode === 'set') { setFirstPin(pin); setPinMode('confirm'); return }
              if (pin !== firstPin) { toast('Les codes ne correspondent pas', 'error'); setPinMode('set'); return }
              updateSettings({ pinHash: await hashPin(pin) })
              setPinMode(null); toast('Code activé')
            }} />
        </div>
      </Sheet>
    <BackupsSheet open={backups} onClose={() => setBackups(false)} />
      <Sheet open={pw !== null} onClose={() => setPw(null)} title={pw?.mode === 'export' ? 'Sauvegarde protégée' : 'Fichier protégé'}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submitPw() }}>
          <p className="text-[13.5px] leading-relaxed text-muted">{pw?.mode === 'export' ? 'Choisis un mot de passe d’au moins 8 caractères. Pécule ne le garde pas : sans lui, personne ne pourra ouvrir ce fichier, toi compris.' : 'Ce fichier est protégé. Saisis le mot de passe choisi lors de l’export.'}</p>
          <input className="field" type="password" autoComplete={pw?.mode === 'export' ? 'new-password' : 'current-password'} placeholder="Mot de passe" aria-label="Mot de passe" value={pwVal} onChange={(e) => setPwVal(e.target.value)} />
          {pw?.mode === 'export' && <input className="field" type="password" autoComplete="new-password" placeholder="Confirme le mot de passe" aria-label="Confirmation du mot de passe" value={pwVal2} onChange={(e) => setPwVal2(e.target.value)} />}
          <Button type="submit" className="w-full" icon={pw?.mode === 'export' ? 'Download' : 'Lock'}>{pw?.mode === 'export' ? 'Télécharger' : 'Ouvrir'}</Button>
        </form>
      </Sheet>
    </Page>
  )
}

function ProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData()
  const update = useStore((s) => s.updateSettings)
  const s = data.settings
  const [target, setTarget] = useState(String(s.monthlySavingsTarget))
  return (
    <Sheet open={open} onClose={onClose} title="Profil" full>
      <div className="space-y-4 py-2">
        <Field label="Prénom"><input className="field" value={s.firstName} onChange={(e) => update({ firstName: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Âge"><input className="field" inputMode="numeric" value={s.age ?? ''} onChange={(e) => update({ age: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></Field>
          <Field label="Logement">
            <select className="field" value={s.livingSituation} onChange={(e) => update({ livingSituation: e.target.value as any })}>
              <option value="parents">Chez mes parents</option><option value="locataire">Locataire</option><option value="proprietaire">Propriétaire</option><option value="autre">Autre</option>
            </select>
          </Field>
        </div>
        <Field label={`Autres dépenses courantes estimées : ${s.otherExpensesEstimate} € / mois`} hint="Utilisée pour les prévisions tant que tes dépenses ne sont pas toutes renseignées.">
          <div className="px-1 pt-1"><Range value={s.otherExpensesEstimate} min={0} max={600} step={10} onChange={(v) => update({ otherExpensesEstimate: v })} /></div>
        </Field>
        <Field label="Objectif d’épargne mensuel">
          <div className="relative"><input className="field num pr-9" inputMode="decimal" value={target} onChange={(e) => { setTarget(e.target.value); const v = parseAmount(e.target.value); if (Number.isFinite(v) && v >= 0) update({ monthlySavingsTarget: v }) }} /><span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">€</span></div>
        </Field>
        <Field label={`Épargne de précaution visée : ${s.emergencyMonths} mois de dépenses`}>
          <div className="px-1 pt-1"><Range value={s.emergencyMonths} min={1} max={12} onChange={(v) => update({ emergencyMonths: v })} /></div>
        </Field>
        <Field label="Mes projets" hint="Utilisé par le coach IA (facultatif) pour personnaliser ses conseils.">
          <textarea className="field min-h-24" value={s.projects} maxLength={400} onChange={(e) => update({ projects: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  )
}
