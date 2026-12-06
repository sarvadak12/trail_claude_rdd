import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";

export default function PageShell({ children, className = "" }) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />
      <main className={`flex-1 px-5 pb-24 pt-32 sm:px-8 lg:px-[60px] lg:pb-32 lg:pt-40 ${className}`}>
        <div className="mx-auto w-full max-w-7xl">{children}</div>
      </main>
      <Footer />
    </div>
  );
}