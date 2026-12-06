/**
 * HistoryCharts — three charts for the Road History dashboard.
 *
 *  A. ReportsOverTimeChart  — Line graph, reports per time bucket
 *  B. DamageTypeBarChart    — Bar graph, count per damage category
 *  C. DamageDistributionPie — Pie chart, % distribution of damage types
 *
 * All powered by recharts (already installed in the project).
 */

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { motion } from "framer-motion";

/* ── shared style constants ─────────────────────────────────────── */
const TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };

const TIP_STYLE = {
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 12,
  color: "hsl(var(--card-foreground))",
  fontSize: 12,
  padding: "8px 12px",
};

const PALETTE = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-4))",
  "hsl(var(--destructive))",
];

const ease = [0.22, 1, 0.36, 1];

/* ── panel wrapper ──────────────────────────────────────────────── */
function Panel({ title, subtitle, delay = 0, children }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.55, delay, ease }}
      className="rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground shadow-sm transition-shadow hover:shadow-md"
    >
      <p className="text-sm font-semibold">{title}</p>
      {subtitle ? <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-5">{children}</div>
    </motion.section>
  );
}

/* ─────────────────────────────────────────────────────────────────
   A. Line graph — reports over time
───────────────────────────────────────────────────────────────── */
export function ReportsOverTimeChart({ data = [], period = "monthly", height = 300 }) {
  if (!data.length) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        No reports found for the selected period.
      </p>
    );
  }

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
          <defs>
            <linearGradient id="histTimeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE[0]} stopOpacity={0.38} />
              <stop offset="100%" stopColor={PALETTE[0]} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={TICK}
            minTickGap={period === "daily" ? 18 : 10}
          />
          <YAxis tickLine={false} axisLine={false} width={40} tick={TICK} allowDecimals={false} />
          <Tooltip contentStyle={TIP_STYLE} />
          <Area
            type="monotone"
            dataKey="count"
            name="Reports"
            stroke={PALETTE[0]}
            strokeWidth={2.5}
            fill="url(#histTimeFill)"
            dot={{ r: 3, fill: PALETTE[0], strokeWidth: 0 }}
            activeDot={{ r: 5 }}
            animationDuration={900}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   B. Bar graph — damage by type
───────────────────────────────────────────────────────────────── */
export function DamageTypeBarChart({ data = [], height = 280 }) {
  if (!data.length) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        No damage type data available.
      </p>
    );
  }

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 24, bottom: 4, left: 4 }}
        >
          <CartesianGrid horizontal={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
          <XAxis type="number" tickLine={false} axisLine={false} tick={TICK} allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="label"
            tickLine={false}
            axisLine={false}
            width={130}
            tick={{ ...TICK, fontSize: 11 }}
          />
          <Tooltip
            contentStyle={TIP_STYLE}
            cursor={{ fill: "hsl(var(--muted)/0.35)" }}
          />
          <Bar
            dataKey="count"
            name="Reports"
            radius={[0, 6, 6, 0]}
            animationDuration={900}
          >
            {data.map((_, i) => (
              <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   C. Pie chart — damage distribution
───────────────────────────────────────────────────────────────── */

function PieTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { name, value, payload: p } = payload[0];
  return (
    <div style={TIP_STYLE}>
      <p className="font-medium">{name}</p>
      <p className="text-muted-foreground">
        {value} reports — {p.pct}%
      </p>
    </div>
  );
}

export function DamageDistributionPie({ data = [], height = 280 }) {
  if (!data.length) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        No distribution data available.
      </p>
    );
  }

  const total = data.reduce((s, d) => s + d.count, 0);
  const withPct = data.map((d) => ({
    ...d,
    pct: total ? Math.round((d.count / total) * 100) : 0,
  }));

  return (
    <div style={{ height }} className="relative w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip content={<PieTooltip />} />
          <Legend
            iconType="circle"
            wrapperStyle={{ fontSize: 12 }}
            formatter={(value, entry) => (
              <span style={{ color: "hsl(var(--card-foreground))" }}>
                {value} ({entry.payload.pct}%)
              </span>
            )}
          />
          <Pie
            data={withPct}
            dataKey="count"
            nameKey="label"
            innerRadius="45%"
            outerRadius="72%"
            paddingAngle={3}
            stroke="none"
            animationDuration={1100}
          >
            {withPct.map((_, i) => (
              <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>

      {/* Centre total label */}
      <div className="pointer-events-none absolute inset-x-0 top-[34%] text-center">
        <p className="text-2xl font-semibold tracking-tight">{total}</p>
        <p className="text-xs text-muted-foreground">total</p>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Composed section — renders all three charts together
───────────────────────────────────────────────────────────────── */
export function HistoryChartsSection({ analytics, period, loading }) {
  if (loading) {
    return (
      <div className="grid gap-6 animate-pulse">
        {[300, 280, 280].map((h, i) => (
          <div key={i} className="rounded-[28px] bg-muted/40" style={{ height: h }} />
        ))}
      </div>
    );
  }

  if (!analytics) return null;

  const { timeSeries = [], byDamageType = [] } = analytics;

  return (
    <div className="space-y-6">
      <Panel
        title="Road damage reports over time"
        subtitle={`Number of reports grouped by ${period} period — based on report timestamps`}
        delay={0}
      >
        <ReportsOverTimeChart data={timeSeries} period={period} />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Reports by damage type"
          subtitle="Count of detections per damage category"
          delay={0.05}
        >
          <DamageTypeBarChart data={byDamageType} />
        </Panel>

        <Panel
          title="Damage distribution"
          subtitle="Percentage share of each damage category"
          delay={0.1}
        >
          <DamageDistributionPie data={byDamageType} />
        </Panel>
      </div>
    </div>
  );
}
