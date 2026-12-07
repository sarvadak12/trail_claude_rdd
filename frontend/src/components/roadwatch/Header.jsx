import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, Route } from "lucide-react";
import MobileNav from "@/components/roadwatch/MobileNav";
import { useAuth } from "@/lib/AuthContext";
import { NAV_LINKS } from "@/content/roadwatch";

export default function Header({ solid = false }) {
  const { isAuthenticated, user } = useAuth();
  const { pathname } = useLocation();
  const onHome = pathname === "/";
  const [isOverHero, setIsOverHero] = useState(!solid);
  const [activeSection, setActiveSection] = useState("");
  const [hidden, setHidden] = useState(false); // slides away while scrolling down

  // Hide the logo and menu when the page scrolls down, bring them back on any scroll up
  // (and always near the top), so they don't sit over the content being read.
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) setHidden(false);
      else if (y > lastY + 6) setHidden(true);
      else if (y < lastY - 6) setHidden(false);
      if (Math.abs(y - lastY) > 6) lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (solid || !onHome) {
      setIsOverHero(false);
      return undefined;
    }
    const updateLogoColor = () => {
      const hero = document.getElementById("top");
      setIsOverHero(Boolean(hero && hero.getBoundingClientRect().bottom > 52));
    };
    updateLogoColor();
    window.addEventListener("scroll", updateLogoColor, { passive: true });
    return () => window.removeEventListener("scroll", updateLogoColor);
  }, [solid, onHome]);

  useEffect(() => {
    if (!onHome) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-40% 0px -50% 0px", threshold: 0 }
    );
    NAV_LINKS.forEach(({ id }) => {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [onHome]);

  const firstName = (user?.full_name || "").trim().split(" ")[0];
  const initial = (user?.full_name || user?.email || "R").trim().charAt(0).toUpperCase();

  return (
    <header
      onFocusCapture={() => setHidden(false)}
      className={`fixed inset-x-0 top-0 z-50 px-5 transition-transform duration-300 ease-out motion-reduce:transition-none sm:px-8 lg:px-0 ${
        hidden ? "-translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between py-5 lg:max-w-none lg:px-[60px]">
        <Link
          to="/"
          className={`flex items-center gap-2 text-sm font-semibold leading-tight transition-colors duration-300 ${
            isOverHero ? "text-hero-foreground" : "text-primary"
          }`}
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-300 ${
              isOverHero ? "border-hero-foreground/40" : "border-primary/40"
            }`}
          >
            <Route className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-base tracking-[-.02em]">RoadWatch</span>
        </Link>

        <div className="flex h-12 items-center rounded-full bg-foreground/80 text-hero-foreground backdrop-blur-md">
          <nav className="hidden h-full items-center gap-8 whitespace-nowrap pl-8 pr-5 text-sm font-medium lg:flex">
            {NAV_LINKS.map(({ label, to, id }) => (
              <Link
                key={id}
                to={to}
                aria-current={activeSection === id ? "location" : undefined}
                className={`relative flex h-full items-center after:absolute after:inset-x-0 after:bottom-4 after:h-px after:origin-left after:bg-hero-foreground after:transition-transform after:duration-300 hover:after:scale-x-100 ${
                  activeSection === id ? "font-semibold after:scale-x-100" : "after:scale-x-0"
                }`}
              >
                {label}
              </Link>
            ))}
          </nav>

          {isAuthenticated ? (
            <div className="hidden h-full items-center gap-1 pl-2 pr-3 lg:flex">
              <Link
                to="/notifications"
                aria-label="Notifications"
                className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-hero-foreground/10"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/profile"
                className="flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors hover:bg-hero-foreground/10"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-hero-foreground/15 text-xs font-semibold">
                  {initial}
                </span>
                <span className="hidden xl:inline">{firstName || "Profile"}</span>
              </Link>
            </div>
          ) : (
            <Link
              to="/login"
              className="hidden h-full items-center whitespace-nowrap pl-4 pr-2 text-sm font-medium transition-colors hover:text-hero-foreground/80 lg:flex"
            >
              Log in
            </Link>
          )}

          <Link
            to="/upload"
            className="h-full whitespace-nowrap rounded-full bg-hero-foreground px-5 text-sm font-semibold text-primary md:min-w-36"
          >
            <span className="flex h-full items-center justify-center">Analyze a road</span>
          </Link>

          <MobileNav />
        </div>
      </div>
    </header>
  );
}