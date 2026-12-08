import { Link } from "react-router-dom";
import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";
import PageHero from "@/components/roadwatch/PageHero";
import DeteriorationSection from "@/components/roadwatch/deterioration/DeteriorationSection";

/* Standalone Deterioration tracking page; the same section also sits on the Road history page. */
export default function SegmentDeterioration({ label = "Deterioration tracking" }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />
      <PageHero
        label={label}
        title="Every 100 m of the road, tracked month by month."
        description="Pick an area and a road. Each dot is a 100 m segment; click one to see how its score changed over time."
      />
      <main className="flex-1 px-5 pb-24 pt-10 sm:px-8 lg:px-[60px]">
        <div className="mx-auto w-full max-w-7xl">
          <DeteriorationSection showHeading={false} />
          <div className="mt-10 flex justify-center">
            <Link to="/public/road-history/records"
              className="rounded-full border border-primary/40 px-7 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5">
              See all past reports and charts
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
