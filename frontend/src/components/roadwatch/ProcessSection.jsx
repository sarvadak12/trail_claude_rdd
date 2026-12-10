import StepSequence from "@/components/roadwatch/StepSequence";
import { FOUR_STEPS } from "@/content/roadwatch";

export default function ProcessSection() {
  return (
    <section id="process" className="bg-background px-5 py-24 sm:px-8 lg:px-[60px] lg:py-32">
      <div className="mx-auto max-w-7xl lg:max-w-none">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-sm font-semibold text-muted-foreground">How it works</p>
          <h2 className="mt-4 text-balance text-3xl font-medium leading-[1.15] tracking-[-.03em] sm:text-[40px]">
            A road problem is easier to understand when you can see the whole picture.
          </h2>
        </div>
        <StepSequence items={FOUR_STEPS} />
      </div>
    </section>
  );
}
