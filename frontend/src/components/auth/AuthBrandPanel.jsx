import { Link } from "react-router-dom";
import { Route } from "lucide-react";
import AuthRoadScene from "@/components/auth/AuthRoadScene";

export default function AuthBrandPanel() {
  return (
    <aside className="flex flex-col bg-primary p-5 text-primary-foreground sm:p-8 lg:justify-center lg:gap-10 lg:p-12">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold transition-opacity hover:opacity-80">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-primary-foreground/40">
          <Route className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-base tracking-[-.02em]">RoadWatch</span>
      </Link>

      <div className="mt-5 hidden max-w-md lg:mt-0 lg:block">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">Welcome to RoadWatch</p>
        <p className="mt-3 text-[26px] font-semibold leading-[1.15] tracking-[-0.03em] lg:text-[30px]">
          Monitor Roads.
          <br />
          Detect Damage.
          <br />
          Build Safer Roads.
        </p>
      </div>

      <div className="mt-5 w-full max-w-xl lg:mt-0">
        <AuthRoadScene />
      </div>
    </aside>
  );
}