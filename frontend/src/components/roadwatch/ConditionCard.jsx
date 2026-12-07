import ConditionMeter from "@/components/roadwatch/ConditionMeter";

const SEV = [
  ["high", "High", "#ef4444"],
  ["medium", "Medium", "#f97316"],
  ["low", "Low", "#eab308"],
];

/** Quality score meter shown beside the output image once the analysis is done. */
export default function ConditionCard({ result }) {
  const counts = result?.severitySummary || {};
  const total = result?.detections?.length ?? 0;
  return (
    <section aria-labelledby="condition-heading" className="rounded-[28px] border border-white/60 bg-card/80 p-6 shadow-sm backdrop-blur-md sm:p-7">
      <h2 id="condition-heading" className="text-lg font-semibold tracking-tight">Road condition</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {total ? `${total} ${total === 1 ? "defect" : "defects"} found in this photo` : "No damage found in this photo"}
      </p>
      <div className="mt-4">
        <ConditionMeter score={result.qualityScore} category={result.qualityCategory} />
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2 text-center">
        {SEV.map(([key, label, color]) => (
          <div key={key} className="rounded-[14px] bg-muted/70 px-3 py-2.5">
            <p className="text-xl font-semibold" style={{ color }}>{counts[key] ?? 0}</p>
            <p className="text-xs text-muted-foreground">{label} severity</p>
          </div>
        ))}
      </div>
    </section>
  );
}
