import {
  Area, Bar, CartesianGrid, ComposedChart, Legend, Line, LineChart, Pie, PieChart, Cell,
  PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

const TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };
const TIP = {
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 12,
  color: "hsl(var(--card-foreground))",
  fontSize: 12,
};
export const PALETTE = [
  "hsl(var(--chart-1))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-4))",
  "hsl(var(--destructive))",
];

/* Quality score (area) + report volume (bars) on two axes */
export function ScoreVolumeChart({ data, height = 320 }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
          <defs>
            <linearGradient id="detScore" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.4} />
              <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={TICK} minTickGap={14} />
          <YAxis yAxisId="s" domain={[0, 100]} tickLine={false} axisLine={false} width={44} tick={TICK} />
          <YAxis yAxisId="c" orientation="right" tickLine={false} axisLine={false} width={36} tick={TICK} allowDecimals={false} />
          <Tooltip contentStyle={TIP} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="c" dataKey="count" name="Reports" fill="hsl(var(--chart-2))" radius={[6, 6, 0, 0]} barSize={22} animationDuration={1000} />
          <Area yAxisId="s" type="monotone" dataKey="value" name="Avg quality score" stroke="hsl(var(--chart-1))" strokeWidth={2.5} fill="url(#detScore)" animationDuration={1200} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* Cumulative reports line */
export function CumulativeChart({ data, height = 260 }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -14 }}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={TICK} minTickGap={14} />
          <YAxis tickLine={false} axisLine={false} width={44} tick={TICK} allowDecimals={false} />
          <Tooltip contentStyle={TIP} />
          <Line type="monotone" dataKey="total" name="Total reports" stroke="hsl(var(--chart-3))" strokeWidth={2.5} dot={{ r: 3 }} animationDuration={1200} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* Donut (pie chart) with centre total */
export function DonutChart({ data, height = 260 }) {
  const total = data.reduce((a, d) => a + d.count, 0);
  return (
    <div style={{ height }} className="relative w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip contentStyle={TIP} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Pie data={data} dataKey="count" nameKey="label" innerRadius="55%" outerRadius="80%" paddingAngle={3} animationDuration={1100} stroke="none">
            {data.map((_, i) => (
              <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-x-0 top-[38%] text-center">
        <p className="text-2xl font-medium tracking-tight">{total}</p>
        <p className="text-xs text-muted-foreground">total</p>
      </div>
    </div>
  );
}

export function DamageRadar({ data, height = 280 }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="hsl(var(--border))" />
          <PolarAngleAxis dataKey="label" tick={TICK} />
          <PolarRadiusAxis tick={false} axisLine={false} />
          <Tooltip contentStyle={TIP} />
          <Radar dataKey="count" name="Detections" stroke="hsl(var(--chart-1))" fill="hsl(var(--chart-1))" fillOpacity={0.35} animationDuration={1200} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
