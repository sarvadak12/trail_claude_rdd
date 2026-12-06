import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const AXIS_TICK = { fill: "hsl(var(--muted-foreground))", fontSize: 12 };

const TOOLTIP_STYLE = {
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "calc(var(--radius) * 0.55)",
  color: "hsl(var(--card-foreground))",
  fontSize: 12,
};

export default function TrendChart({ data = [], height = 280, kind = "area", valueLabel = "Reports" }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {kind === "bar" ? (
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={12} />
            <YAxis tickLine={false} axisLine={false} width={44} tick={AXIS_TICK} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "hsl(var(--muted) / 0.35)" }} />
            <Bar
              dataKey="value"
              name={valueLabel}
              fill="hsl(var(--chart-1))"
              radius={[6, 6, 0, 0]}
              animationDuration={900}
            />
          </BarChart>
        ) : (
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -14 }}>
            <defs>
              <linearGradient id="roadTrendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="hsl(var(--chart-1))" stopOpacity={0.34} />
                <stop offset="100%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" strokeDasharray="3 6" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={12} />
            <YAxis tickLine={false} axisLine={false} width={44} tick={AXIS_TICK} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Area
              type="monotone"
              dataKey="value"
              name={valueLabel}
              stroke="hsl(var(--chart-1))"
              strokeWidth={2}
              fill="url(#roadTrendFill)"
              animationDuration={900}
            />
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}