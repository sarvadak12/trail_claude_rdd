import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { FAQ_ITEMS } from "@/content/roadwatch";

export default function FAQSection() {
  return (
    <section id="faq" className="bg-background px-5 py-24 sm:px-8 lg:px-[60px] lg:py-32">
      <div className="grid w-full gap-12 lg:grid-cols-[.75fr_1.25fr]">
        <div>
          <p className="text-sm font-semibold">FAQ</p>
          <h2 className="mt-5 font-medium tracking-[-.04em]">Good questions deserve clear answers.</h2>
          <p className="mt-6 section-subtitle leading-relaxed text-muted-foreground">
            Want to see it working? <Link to="/upload" className="font-semibold text-foreground">Analyze a road image</Link>.
          </p>
        </div>
        <div className="border-b border-foreground/20 lg:mt-14">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group border-t border-foreground/20 py-7">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-xl font-medium">
                <span>{item.question}</span>
                <Plus
                  className="h-6 w-6 shrink-0 transition-transform duration-200 group-open:rotate-45"
                  aria-hidden="true"
                />
              </summary>
              <p className="max-w-2xl pt-5 leading-relaxed text-muted-foreground">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}