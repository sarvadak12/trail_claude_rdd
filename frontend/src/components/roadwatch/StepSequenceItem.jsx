import { History, ImageUp, MapPin, ScanSearch } from "lucide-react";

const ICONS = [ImageUp, ScanSearch, MapPin, History];

export default function StepSequenceItem({ item, index }) {
  const Icon = ICONS[index % ICONS.length];

  return (
    <li
      className="group relative flex flex-col items-center rounded-[22px] border border-border/60 bg-card px-6 pb-7 pt-6 text-center shadow-[0_20px_40px_-32px_hsl(var(--primary)/0.5)] transition-transform duration-300 hover:-translate-y-1"
    >
      <span className="relative z-10 flex h-[52px] w-[52px] items-center justify-center rounded-[16px] bg-primary text-primary-foreground shadow-[0_8px_18px_-10px_hsl(var(--primary)/0.6)]">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="mt-5 text-sm font-semibold tabular-nums text-muted-foreground">Step {item.n}</span>
      <h3 className="mt-1.5 text-lg font-medium">{item.title}</h3>
      <p className="mt-2 max-w-[260px] text-sm leading-relaxed text-muted-foreground">{item.text}</p>
    </li>
  );
}
