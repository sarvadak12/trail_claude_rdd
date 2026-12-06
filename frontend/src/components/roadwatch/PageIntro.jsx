import RoadPulseLine from "@/components/roadwatch/RoadPulseLine";

export default function PageIntro({ label, title, description, actions }) {
  return (
    <header>
      <div className="flex items-center gap-3 text-primary">
        <RoadPulseLine />
        {label ? <p className="text-sm font-semibold">{label}</p> : null}
      </div>
      <h1 className="mt-6 max-w-3xl text-4xl font-medium leading-[1.04] tracking-[-.04em] sm:text-5xl lg:text-6xl">
        {title}
      </h1>
      {description ? (
        <p className="section-subtitle mt-5 max-w-2xl leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {actions ? <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div> : null}
    </header>
  );
}