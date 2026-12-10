import StepSequenceItem from "@/components/roadwatch/StepSequenceItem";

export default function StepSequence({ items }) {
  return (
    <div className="relative mt-14">
      {/* line joining the steps (wide screens) */}
      <div className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[46px] hidden h-[2px] rounded-full bg-primary/70 lg:block" aria-hidden="true" />
      <ol className="relative grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item, index) => (
          <StepSequenceItem key={item.n} item={item} index={index} />
        ))}
      </ol>
    </div>
  );
}
