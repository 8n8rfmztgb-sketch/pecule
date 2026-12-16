// Moteur d'alertes partagé : exécuté dans l'application (au premier plan)
// ET côté serveur par la fonction planifiée qui envoie les notifications push.
// Chaque alerte possède une clé unique : elle n'est jamais envoyée deux fois.

import type { AppData, DateStr, NotificationType } from './types'
import { projection, reliability, wishStats } from './copilot'
import { generateInsights, monthlyReport, weeklyReport } from './coach'
import { alive, balancesSummary, goalStats, monthOverview, pendingOccurrences, unusualExpenses } from './finance'
import { iouSummary, keyDates, tightPlan } from './extras'
import { addDays, diffDays, fmt, fmtDate, fmtDayEnd, monthKey, parseDate, relDay, shiftMonth, startOfWeek } from './utils'

export interface Alert {
  key: string
  type: NotificationType
  title: string
  body: string
  url: string
}

export interface AlertContext {
  date: DateStr
  hour: number
}

export function inQuietHours(hour: number, start: number, end: number) {
  if (start === end) return false
  return start < end ? hour >= start && hour < end : hour >= start || hour < end
}

export function computeAlerts(data: AppData, ctx: AlertContext): Alert[] {
  const p = data.settings.notif
  if (inQuietHours(ctx.hour, p.quietStart, p.quietEnd)) return []
  const ref = ctx.date
  const out: Alert[] = []
  const on = (t: NotificationType) => p.enabled[t] !== false
  const push = (a: Alert) => { if (on(a.type)) out.push(a) }

  // Prélèvements et abonnements à venir
  const horizon = addDays(ref, Math.max(p.billDaysBefore, 7))
  for (const o of pendingOccurrences(data, ref, horizon, ref)) {
    const r = o.recurring
    const days = diffDays(ref, o.date)
    if (r.kind === 'expense') {
      const before = r.remindDaysBefore ?? p.billDaysBefore
      if (r.isSubscription && r.frequency !== 'monthly' && r.frequency !== 'weekly' && days <= Math.max(before, 7)) {
        push({ key: `sub:${r.id}:${o.date}`, type: 'subscription_renewal', title: `Renouvellement : ${r.name}`, body: `${r.name} sera renouvelé ${relDay(o.date, ref).toLowerCase()} pour ${fmt(o.amount)}. Toujours utile ? C'est le moment de résilier si besoin.`, url: '/abonnements' })
      } else if (days <= before) {
        push({ key: `bill:${r.id}:${o.date}`, type: 'bill_upcoming', title: `Prélèvement ${relDay(o.date, ref).toLowerCase()}`, body: `${r.name} : ${fmt(o.amount)} le ${fmtDayEnd(o.date)}`, url: '/calendrier' })
      }
    } else if (days <= 1) {
      push({ key: `inc:${r.id}:${o.date}`, type: 'income_expected', title: 'Revenu attendu', body: `${r.name} (${fmt(o.amount)}) est prévu ${relDay(o.date, ref).toLowerCase()}.`, url: '/' })
    }
  }
  // Revenus en retard à confirmer
  for (const o of pendingOccurrences(data, addDays(ref, -10), addDays(ref, -2), ref).filter((x) => x.recurring.kind === 'income')) {
    push({ key: `incconf:${o.recurring.id}:${o.date}`, type: 'income_expected', title: 'As-tu reçu ton revenu ?', body: `${o.recurring.name} était prévu le ${fmtDate(o.date, 'day')}. Confirme sa réception pour garder des prévisions justes.`, url: '/' })
  }

  // Budgets
  const ov = monthOverview(data, ref)
  for (const s of ov.statuses) {
    if (s.state === 'over') push({ key: `bo:${s.budget.id}:${ov.mk}`, type: 'budget_over', title: `Budget ${s.label} dépassé`, body: `${fmt(s.spent)} dépensés sur ${fmt(s.effective)}.`, url: '/budgets' })
    else if (s.state === 'watch') push({ key: `br:${s.budget.id}:${ov.mk}`, type: 'budget_risk', title: `Budget ${s.label} à surveiller`, body: `${Math.round(s.pct * 100)} % utilisés au jour ${ov.day}. Il te reste ${fmt(s.perDay)} par jour.`, url: '/budgets' })
  }

  // Solde faible (au plus une fois par semaine)
  const bal = balancesSummary(data, ref)
  const active = data.transactions.some((t) => !t.deleted) || data.recurrings.some((r) => !r.deleted)
  if (data.settings.onboarded && active && bal.liquid < p.lowBalanceThreshold) {
    push({ key: `lb:${startOfWeek(ref)}`, type: 'low_balance', title: 'Solde faible', body: `Ton solde disponible est de ${fmt(bal.liquid)} (seuil : ${fmt(p.lowBalanceThreshold)}).`, url: '/comptes' })
  }

  // Découvert prévu dans les 60 jours (au plus une fois par semaine)
  if (data.settings.onboarded && active) {
    const proj = projection(data, ref, 60)
    if (proj.firstNegative) push({ key: `od:${startOfWeek(ref)}`, type: 'low_balance', title: 'Découvert prévu', body: `Si rien ne change, ton solde passerait à découvert vers le ${fmtDate(proj.firstNegative.date, 'day')} (${fmt(proj.min.value)} au plus bas). Ouvre la météo financière pour voir pourquoi.`, url: '/' })
  }

  // Pointage avec la banque : rappel hebdomadaire s'il date de plus de 7 jours
  if (data.settings.onboarded && active && reliability(data, ref).reconciledDaysAgo > 7 && parseDate(ref).getDay() === 0) {
    push({ key: `rc:${ref}`, type: 'reconcile', title: 'Pointage de la semaine', body: 'Une minute pour comparer tes soldes avec ta banque : c’est la garantie que tes prévisions sont justes.', url: '/' })
  }

  // Échéance d'un placement (PEL, compte à terme…) : un mois avant, puis le jour même
  for (const a of alive(data.accounts)) {
    if (!a.maturityDate || a.archived) continue
    const days = diffDays(ref, a.maturityDate)
    if (days === 30 || (days < 30 && days > 0 && !data.notifications.some((n) => n.key === `mat:${a.id}:${a.maturityDate}:avant`))) push({ key: `mat:${a.id}:${a.maturityDate}:avant`, type: 'key_date', title: `${a.name} arrive à échéance`, body: `Échéance le ${fmtDayEnd(a.maturityDate)} Pense à décider quoi faire de cet argent (le garder, le replacer…).`, url: '/comptes' })
    if (days === 0) push({ key: `mat:${a.id}:${a.maturityDate}:jour`, type: 'key_date', title: `Échéance aujourd’hui : ${a.name}`, body: 'Ton placement arrive à échéance aujourd’hui. Vérifie auprès de ta banque ce qu’il devient.', url: '/comptes' })
  }

  // Liste d'envies : délai de réflexion terminé
  for (const w of wishStats(data).ready) {
    push({ key: `wish:${w.id}`, type: 'wish_ready', title: `Toujours envie de « ${w.name} » ?`, body: `Le délai de réflexion est passé. ${fmt(w.price)} : on décide ensemble ?`, url: '/envies' })
  }

  // Dépenses inhabituelles des 2 derniers jours
  for (const u of unusualExpenses(data, ref, 2)) {
    push({ key: `ue:${u.tx.id}`, type: 'unusual_expense', title: 'Dépense inhabituelle', body: `${u.tx.description || 'Dépense'} : ${fmt(u.tx.amount)}${u.typical ? ` (habituellement ${fmt(u.typical)})` : ''}.`, url: '/transactions' })
  }

  // Remboursements attendus ou dus
  const ious = iouSummary(data, ref)
  for (const i of [...ious.soon, ...ious.late]) {
    push({ key: `iou:${i.id}:${i.dueDate}`, type: 'iou_reminder', title: i.direction === 'owed_to_me' ? `${i.person} te doit ${fmt(i.amount)}` : `Tu dois ${fmt(i.amount)} à ${i.person}`, body: i.dueDate! < ref ? `Échéance dépassée depuis le ${fmtDayEnd(i.dueDate!)}` : `À régler ${relDay(i.dueDate!, ref).toLowerCase()}.`, url: '/remboursements' })
  }

  // Dates clés dans les 7 jours
  for (const k of keyDates(data, ref, 1).filter((k) => diffDays(ref, k.date) <= 7)) {
    push({ key: `kd:${k.id}:${k.date}`, type: 'key_date', title: k.label, body: `${relDay(k.date, ref)}${k.detail ? ' · ' + k.detail : ''}`, url: '/assistant' })
  }

  // Mode mois serré
  const tight = tightPlan(data, ref)
  if (tight.active && tight.mode === 'auto') push({ key: `tight:${ov.mk}`, type: 'low_balance', title: 'Mode mois serré activé', body: `Ton solde prévu passe dans le rouge. Limite tes dépenses à ${fmt(tight.perDay)} par jour jusqu’à la fin du mois.`, url: '/' })

  // Objectifs atteints
  for (const g of alive(data.goals).filter((g) => !g.archived)) {
    if (goalStats(data, g, ref).achieved) push({ key: `goal:${g.id}`, type: 'goal_reached', title: 'Objectif atteint ! 🎉', body: `Tu as atteint ton objectif « ${g.name} ». Bravo !`, url: '/epargne' })
  }

  // Rappels à heure fixe
  if (ctx.hour >= p.reminderHour) {
    const loggedToday = data.transactions.some((t) => !t.deleted && t.createdAt.slice(0, 10) === ref)
    const freq = p.logReminderFrequency
    const dayIdx = Math.floor(parseDate(ref).getTime() / 86400000)
    const due = freq === 'daily' || (freq === 'every2days' && dayIdx % 2 === 0) || (freq === 'weekly' && parseDate(ref).getDay() === 0)
    if (freq !== 'off' && due && !loggedToday) push({ key: `log:${ref}`, type: 'log_reminder', title: 'Tes dépenses du jour', body: "Prends 20 secondes pour noter tes dépenses d'aujourd'hui (ou valider une journée sans dépense).", url: '/?ajout=depense' })

    // Rappel d'épargne : après réception des revenus, puis au 15 du mois
    const dom = parseDate(ref).getDate()
    if (ov.incomeReceived > 0 && ov.savingsLeftToDo > 0 && (dom <= 7 || dom === 15)) push({ key: `save:${ov.mk}:${dom <= 7 ? 'a' : 'b'}`, type: 'save_reminder', title: "C'est le moment d'épargner", body: `Il reste ${fmt(ov.savingsLeftToDo)} à mettre de côté ce mois-ci pour atteindre ton objectif de ${fmt(ov.savingsTarget)}.`, url: '/epargne' })

    // Bilans
    if (parseDate(ref).getDay() === p.weeklyReportDay) {
      const w = weeklyReport(data, addDays(ref, 1))
      push({ key: `wr:${w.start}`, type: 'weekly_report', title: 'Ton bilan de la semaine', body: [w.lines[0], w.lines[2], w.roundUp.total > 0 ? `Arrondi : ${fmt(w.roundUp.total)} auraient pu être épargnés` : w.lines[3]].join(' · '), url: '/coach' })
    }
    if (dom === 1) {
      const m = monthlyReport(data, shiftMonth(monthKey(ref), -1))
      push({ key: `mr:${m.mk}`, type: 'monthly_report', title: m.title, body: m.lines.slice(0, 2).join(' · '), url: '/coach' })
    }

    // Conseil personnalisé : au plus un tous les 3 jours
    const bucket = Math.floor(dayIdx / 3)
    const ins = generateInsights(data, ref).find((i) => i.severity !== 'success' && !i.id.startsWith('bo-') && !i.id.startsWith('bills-'))
    if (ins) push({ key: `adv:${bucket}`, type: 'advice', title: ins.title, body: ins.body, url: '/coach' })
  }

  return out
}
