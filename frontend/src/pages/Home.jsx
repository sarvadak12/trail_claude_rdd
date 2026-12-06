import Header from "@/components/roadwatch/Header";
import Hero from "@/components/roadwatch/Hero";
import CoverageSection from "@/components/roadwatch/CoverageSection";
import DamageTypesSection from "@/components/roadwatch/DamageTypesSection";
import ProcessSection from "@/components/roadwatch/ProcessSection";
import AnalysisSection from "@/components/roadwatch/AnalysisSection";
import CommunitySection from "@/components/roadwatch/CommunitySection";
import SnapshotSection from "@/components/roadwatch/SnapshotSection";
import ReportSection from "@/components/roadwatch/ReportSection";
import FAQSection from "@/components/roadwatch/FAQSection";
import Footer from "@/components/roadwatch/Footer";
import Reveal from "@/components/roadwatch/Reveal";

export default function Home() {
  return (
    <main className="bg-background">
      <Header />
      <Hero />
      <CoverageSection />
      <DamageTypesSection />
      <Reveal><ProcessSection /></Reveal>
      <AnalysisSection />
      <CommunitySection />
      <Reveal><SnapshotSection /></Reveal>
      <ReportSection />
      <Reveal><FAQSection /></Reveal>
      <Footer />
    </main>
  );
}