import { Area, AreaChart, Bar, BarChart, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine, CartesianGrid, Legend, ComposedChart } from 'recharts'
import { fmt, fmtDate } from '../lib/utils'
import { useHidden } from './ui'

export { Area, AreaChart, Bar, BarChart, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine, CartesianGrid, Legend, ComposedChart }

export const axisProps = { tick: { fill: 'var(--faint)', fontSize: 11 }, axisLine: false, tickLine: false } as const

export function ChartTooltip({ active, payload, label, labelFormat, names }: any) {
  const hidden = useHidden()
  if (!active || !payload?.length) return null
  const lab = labelFormat ? labelFormat(label) : typeof label === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(label) ? fmtDate(label, 'day') : label
  return (
    <div className="rounded-xl bg-[var(--surface-solid)] px-3 py-2 text-[12px] shadow-xl ring-1 ring-line">
      {lab && <p className="mb-1 font-semibold text-muted">{lab}</p>}
      {payload.filter((p: any) => p.value !== null && p.value !== undefined).map((p: any) => (
        <p key={p.dataKey} className="num flex items-center gap-1.5 font-semibold">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
          {names?.[p.dataKey] ?? p.name}: {hidden ? '••••' : fmt(p.value)}
        </p>
      ))}
    </div>
  )
}

export const compactEur = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1).replace('.0', '').replace('.', ',')} k€` : `${Math.round(v)} €`)
