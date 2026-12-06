import PageShell from "@/components/roadwatch/PageShell";
import PageIntro from "@/components/roadwatch/PageIntro";
import ReportForm from "@/components/roadwatch/ReportForm";
import { DAMAGE_TYPES } from "@/lib/roadwatch";

export default function ReportRoadDamage() {
  return (
    <PageShell>
      <PageIntro
        label="Report road damage"
        title="See a problem? Tell us about it."
        description="If you come across a damaged road, you can share an image and its location through RoadWatch."
      />

      <div className="mt-12 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
        <ReportForm className="rounded-[28px]" />

        <aside className="space-y-6">
          <div className="rounded-[24px] border border-border/60 bg-card p-6 text-card-foreground">
            <p className="text-sm font-semibold">Damage types</p>
            <ul className="mt-4 space-y-3">
              {DAMAGE_TYPES.map((type) => (
                <li key={type.value} className="flex items-center gap-3 text-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                  {type.label}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-[24px] bg-muted p-6">
            <p className="text-sm font-semibold">What happens to a report</p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              The report is sent to your RoadWatch service with the photo, the road location and the damage type. It
              then appears in road reports, on the map once coordinates are available, and in road history.
            </p>
          </div>
        </aside>
      </div>
    </PageShell>
  );
}