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
      <h2 id="condition-heading" className="card-title">Road condition</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {total ? `${total} ${total === 1 ? "defect" : "defects"} found in this photo` : "No damage found in this photo"}
      </p>
      {/* meter beside the severity counts on wide screens, stacked on phones */}
      <div className="mt-4 grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_150px]">
        <ConditionMeter score={result.qualityScore} category={result.qualityCategory} />
        <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-1">
          {SEV.map(([key, label, color]) => (
            <div key={key} className="flex flex-col items-center rounded-[14px] bg-muted/70 px-3 py-2.5 sm:flex-row sm:justify-between sm:text-left">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-xl font-semibold" style={{ color }}>{counts[key] ?? 0}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
