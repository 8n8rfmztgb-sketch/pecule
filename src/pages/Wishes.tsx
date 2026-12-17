import { SpaceLinks } from '../components/SpaceLinks'
import { useMemo, useState } from 'react'
import { useData, useStore } from '../lib/store'
import { canAfford, wishStats } from '../lib/copilot'
import { alive } from '../lib/finance'
import { fmt, fmtDate, parseAmount, round2, today } from '../lib/utils'
import type { Wish } from '../lib/types'
import { Icon } from '../components/icons'
import { Button, Card, Field, Money, Page, SectionTitle, Segmented, Sheet, haptic, useConfirm } from '../components/ui'

const DELAYS = [{ value: '24', label: '24 h' }, { value: '48', label: '48 h' }, { value: '168', label: '7 jours' }]

function left(w: Wish) {
  const ms = new Date(w.decideAfter).getTime() - Date.now()
  if (ms <= 0) return null
  const h = Math.ceil(ms / 3600000)
  return h >= 24 ? `${Math.ceil(h / 24)} j` : `${h} h`
}

export default function Wishes() {
  const data = useData()
  const { upsert, remove, openAdd, toast } = useStore.getState()
  const st = useMemo(() => wishStats(data), [data])
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ name: '', price: '', url: '', delay: '48' })
  const [confirm, node] = useConfirm()
  const done = alive(data.wishes).filter((w) => w.status !== 'waiting').sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? '')).slice(0, 20)

  const add = () => {
    const price = parseAmount(f.price)
    if (!f.name.trim() || !Number.isFinite(price) || price <= 0) return toast('Indique un nom et un prix', 'error')
    upsert('wishes', { name: f.name.trim(), price: round2(price), url: f.url.trim() || undefined, status: 'waiting', decideAfter: new Date(Date.now() + Number(f.delay) * 3600000).toISOString() } as any)
    haptic(10); setAdding(false); setF({ name: '', price: '', url: '', delay: '48' })
    toast('Ajouté : on en reparle après le délai de réflexion')
  }
  const decide = (w: Wish, status: 'bought' | 'dropped') => {
    upsert('wishes', { ...w, status, decidedAt: new Date().toISOString() })
    haptic(12)
    if (status === 'bought') openAdd({ kind: 'expense', preset: { amount: w.price, description: w.name } })
    else toast(`Bien joué : ${fmt(w.price)} gardés 💪`)
  }

  return (
    <Page title="Liste d’envies" back right={<Button size="sm" icon="Plus" onClick={() => setAdding(true)}>Ajouter</Button>}>
      <SpaceLinks space="avenir" />
      <Card className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-good/15 text-good"><Icon name="PiggyBank" size={20} /></span>
        <div><p className="text-[13px] text-muted">Achats évités grâce au temps de réflexion</p><Money value={st.avoided} className="text-[22px] font-bold" /></div>
      </Card>
      <p className="mt-2 px-1 text-[12.5px] leading-snug text-faint">Note ce qui te tente, laisse passer le délai, puis décide à tête reposée. L’app te dit si c’est raisonnable maintenant.</p>

      <SectionTitle>En réflexion</SectionTitle>
      {st.waiting.length === 0 && <Card className="text-center text-[14px] text-muted">Rien en attente. Une envie ? Ajoute-la ici avant d’acheter.</Card>}
      <div className="space-y-2">
        {st.waiting.map((w) => {
          const wait = left(w)
          const aff = canAfford(data, w.price, today())
          return (
            <Card key={w.id} className="!p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold">{w.name}</p>
                  <p className="text-[12.5px] text-muted">{aff.verdict === 'attends' ? (aff.from ? `Raisonnable à partir du ${fmtDate(aff.from, 'day')}` : 'Pas raisonnable dans les 60 jours') : aff.verdict === 'oui' ? 'Raisonnable dès maintenant' : 'Possible, mais ça serre ton budget'}</p>
                  {w.url && <a href={w.url} target="_blank" rel="noreferrer" className="text-[12.5px] font-semibold text-accent">Voir le produit</a>}
                </div>
                <Money value={w.price} className="shrink-0 text-[16px] font-bold" />
              </div>
              {wait ? (
                <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-muted"><Icon name="Hourglass" size={14} />Encore {wait} de réflexion</p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button size="sm" variant="secondary" onClick={() => decide(w, 'dropped')}>Finalement non</Button>
                  <Button size="sm" onClick={() => decide(w, 'bought')}>Je le veux toujours</Button>
                </div>
              )}
              <button className="mt-2 text-[12px] text-faint" onClick={async () => { if (await confirm({ title: 'Retirer cette envie ?', confirm: 'Retirer', danger: true })) remove('wishes', w.id) }}>Retirer</button>
            </Card>
          )
        })}
      </div>

      {done.length > 0 && <>
        <SectionTitle>Décidées</SectionTitle>
        <Card className="!py-1">
          {done.map((w) => (
            <div key={w.id} className="flex items-center justify-between border-b border-line py-2.5 text-[14px] last:border-0">
              <span className="text-muted">{w.status === 'dropped' ? '✋ ' : '🛍️ '}{w.name}</span>
              <Money value={w.price} className={w.status === 'dropped' ? 'text-good' : ''} />
            </div>
          ))}
        </Card>
      </>}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Nouvelle envie">
        <div className="space-y-3">
          <Field label="Quoi ?"><input className="field" value={f.name} maxLength={60} placeholder="Ex. Raquette de padel" onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Prix"><input className="field num" inputMode="decimal" value={f.price} placeholder="0,00" onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^0-9.,]/g, '') })} /></Field>
          <Field label="Lien (facultatif)"><input className="field" inputMode="url" value={f.url} placeholder="https://…" onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <Field label="Temps de réflexion"><Segmented value={f.delay} onChange={(v) => setF({ ...f, delay: v })} options={DELAYS} /></Field>
          <Button className="w-full" icon="Star" onClick={add}>Ajouter à ma liste</Button>
        </div>
      </Sheet>
      {node}
    </Page>
  )
}
