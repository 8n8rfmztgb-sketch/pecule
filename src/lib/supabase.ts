import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Seules l'URL et la clé "anon" (publique, protégée par les politiques RLS) sont exposées.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const cloudConfigured = Boolean(url && anon)

export const supabase: SupabaseClient | null = cloudConfigured
  ? createClient(url!, anon!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'pecule-auth' },
    })
  : null

export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? ''

/** Les fonctions Netlify sont disponibles sous /api (voir netlify.toml) */
export const API_BASE = './api'

export async function authedFetch(path: string, init: RequestInit = {}) {
  if (!supabase) throw new Error('Cloud non configuré')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Non connecté')
  return fetch(`${API_BASE}/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  })
}
