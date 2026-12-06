import StepSequence from "@/components/roadwatch/StepSequence";
import { FOUR_STEPS } from "@/content/roadwatch";

export default function ProcessSection() {
  return (
    <section id="process" className="bg-background px-5 py-24 sm:px-8 lg:px-[60px] lg:py-32">
      <div className="mx-auto max-w-7xl lg:max-w-none">
        <p className="text-sm font-semibold">How it works</p>
        <div className="mt-5 grid items-end gap-8 lg:grid-cols-4 lg:gap-4">
          <h2 className="max-w-3xl text-5xl font-medium tracking-[-.04em] sm:text-6xl lg:col-span-2">
            A road problem is easier to understand when you can see the whole picture.
          </h2>
          <p className="section-subtitle leading-relaxed text-foreground lg:col-span-2 lg:col-start-3 lg:max-w-lg lg:self-center">
            Upload an image, let the analysis find what is there, place it on a map, and follow the same road over
            time.
          </p>
        </div>
        <StepSequence items={FOUR_STEPS} />
      </div>
    </section>
  );
}