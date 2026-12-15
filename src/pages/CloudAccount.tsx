import { useState } from 'react'
import { useStore } from '../lib/store'
import { authedFetch, cloudConfigured, supabase } from '../lib/supabase'
import { syncNow } from '../lib/sync'
import { Icon } from '../components/icons'
import { Badge, Button, Card, Field, Page, SectionTitle, Segmented, useConfirm } from '../components/ui'

export function AuthForm({ onSuccess }: { onSuccess?: () => void }) {
  const toast = useStore((s) => s.toast)
  const [mode, setMode] = useState<'login' | 'signup' | 'magic'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  if (!supabase) return <p className="text-[14px] text-muted">Le service cloud n’est pas configuré sur cette installation.</p>

  const submit = async () => {
    setErr(''); setMsg('')
    if (!/^\S+@\S+\.\S+$/.test(email)) { setErr('Adresse e-mail invalide'); return }
    if (mode !== 'magic' && password.length < 8) { setErr('8 caractères minimum'); return }
    setBusy(true)
    try {
      const redirect = location.origin + location.pathname
      if (mode === 'login') {
        const { error } = await supabase!.auth.signInWithPassword({ email, password })
        if (error) throw error
        toast('Connecté')
        onSuccess?.()
      } else if (mode === 'signup') {
        const { data, error } = await supabase!.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
        if (error) throw error
        if (data.session) { toast('Compte créé'); onSuccess?.() } else setMsg('Vérifie ta boîte mail pour confirmer ton adresse, puis connecte-toi.')
      } else {
        const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } })
        if (error) throw error
        setMsg('Lien de connexion envoyé : ouvre-le depuis cet appareil.')
      }
    } catch (e: any) {
      const m = String(e?.message ?? '')
      setErr(m.includes('Invalid login') ? 'E-mail ou mot de passe incorrect' : m.includes('already registered') ? 'Un compte existe déjà avec cette adresse' : m.includes('rate') ? 'Trop de tentatives, réessaie dans quelques minutes' : 'Connexion impossible. Vérifie ta connexion Internet.')
    } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      <Segmented value={mode} onChange={(v) => { setMode(v); setErr(''); setMsg('') }} options={[{ value: 'login', label: 'Connexion' }, { value: 'signup', label: 'Créer un compte' }, { value: 'magic', label: 'Lien e-mail' }]} />
      <Field label="E-mail"><input className="field" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} /></Field>
      {mode !== 'magic' && <Field label="Mot de passe" hint={mode === 'signup' ? '8 caractères minimum' : undefined}><input className="field" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} /></Field>}
      {err && <p className="text-[13px] font-medium text-bad">{err}</p>}
      {msg && <p className="rounded-2xl bg-good/10 p-3 text-[13.5px]">{msg}</p>}
      <Button className="w-full" loading={busy} onClick={submit}>{mode === 'login' ? 'Se connecter' : mode === 'signup' ? 'Créer mon compte' : 'Recevoir le lien'}</Button>
    </div>
  )
}

export default function CloudAccount() {
  const { sync, userEmail, lastSync, toast, wipeLocal } = useStore()
  const [confirm, node] = useConfirm()
  const [busy, setBusy] = useState(false)

  if (!cloudConfigured) {
    return (
      <Page title="Compte" back>
        <Card className="space-y-3">
          <div className="flex items-center gap-3"><Icon name="CloudOff" size={22} className="text-muted" /><p className="text-[15px] font-semibold">Mode local</p></div>
          <p className="text-[14px] leading-relaxed text-muted">Cette installation n’est pas reliée à Supabase : tes données restent uniquement sur cet appareil (IndexedDB). Pense à exporter régulièrement une sauvegarde depuis Réglages › Mes données.</p>
          <p className="text-[14px] leading-relaxed text-muted">Pour activer la connexion sécurisée, la synchronisation entre appareils et les notifications push, suis le guide <b>DEPLOIEMENT.md</b> fourni avec le projet (configuration gratuite, ~15 minutes).</p>
        </Card>
      </Page>
    )
  }

  return (
    <Page title="Compte" back>
      {node}
      {!userEmail ? (
        <Card>
          <p className="mb-1 text-[16px] font-semibold">Sauvegarde et synchronisation</p>
          <p className="mb-4 text-[13.5px] text-muted">Connecte-toi pour sauvegarder tes données, les retrouver sur tous tes appareils et recevoir les notifications push.</p>
          <AuthForm onSuccess={() => syncNow()} />
        </Card>
      ) : (
        <>
          <Card className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="grad-accent grid h-11 w-11 place-items-center rounded-full text-white"><Icon name="User" size={20} /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold">{userEmail}</p><p className="text-[12.5px] text-muted">{lastSync ? `Dernière synchro : ${new Date(lastSync).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Pas encore synchronisé'}</p></div>
              <Badge tone={sync === 'error' ? 'bad' : sync === 'offline' ? 'warn' : 'good'}>{sync === 'syncing' ? 'En cours' : sync === 'error' ? 'Erreur' : sync === 'offline' ? 'Hors ligne' : 'À jour'}</Badge>
            </div>
            <Button variant="secondary" className="w-full" icon="RefreshCw" loading={busy || sync === 'syncing'} onClick={async () => { setBusy(true); const ok = await syncNow(); setBusy(false); toast(ok ? 'Synchronisé' : 'Synchronisation impossible', ok ? 'success' : 'error') }}>Synchroniser maintenant</Button>
          </Card>
          <SectionTitle>Sécurité</SectionTitle>
          <Card className="space-y-2 text-[13.5px] leading-relaxed text-muted">
            <p className="flex gap-2"><Icon name="ShieldCheck" size={16} className="mt-0.5 shrink-0 text-good" />Tes données sont isolées par des politiques de sécurité (RLS) : personne d’autre ne peut les lire.</p>
            <p className="flex gap-2"><Icon name="Lock" size={16} className="mt-0.5 shrink-0 text-good" />Connexion chiffrée (HTTPS) et aucune clé secrète dans l’application.</p>
            <p className="flex gap-2"><Icon name="WifiOff" size={16} className="mt-0.5 shrink-0 text-good" />Fonctionne hors connexion : les modifications sont fusionnées au retour du réseau.</p>
          </Card>
          <div className="mt-4 space-y-2">
            <Button variant="secondary" className="w-full" icon="LogOut" onClick={async () => {
              if (!(await confirm({ title: 'Se déconnecter ?', text: 'Tes données restent disponibles sur cet appareil ; la synchronisation sera suspendue.', confirm: 'Déconnexion' }))) return
              await supabase!.auth.signOut()
              toast('Déconnecté')
            }}>Se déconnecter</Button>
            <Button variant="danger" className="w-full" icon="Trash2" onClick={async () => {
              if (!(await confirm({ title: 'Supprimer définitivement ton compte ?', text: 'Toutes tes données (cloud et appareil) seront effacées. Action irréversible (droit à l’effacement, RGPD).', confirm: 'Supprimer', danger: true }))) return
              try {
                const r = await authedFetch('delete-account', { method: 'POST' })
                if (!r.ok) throw new Error()
                await supabase!.auth.signOut()
                await wipeLocal()
                location.reload()
              } catch { toast('Suppression impossible, réessaie plus tard', 'error') }
            }}>Supprimer mon compte et mes données</Button>
          </div>
        </>
      )}
    </Page>
  )
}
