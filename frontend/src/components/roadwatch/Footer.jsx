import { Link } from "react-router-dom";
import { Copyright, Route } from "lucide-react";
import { APP_LINKS, BRAND, NAV_LINKS } from "@/content/roadwatch";

const LINK = "block text-muted-foreground transition-colors hover:text-foreground";
const HEADING = "text-sm font-semibold text-foreground";

export default function Footer() {
  return (
    <footer className="bg-secondary px-5 py-14 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <Link to="/" className="inline-flex items-center gap-4 text-primary">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-primary">
            <Route className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="text-2xl font-semibold tracking-[-.03em] sm:text-3xl">{BRAND.name}</span>
        </Link>
        <p className="mt-5 max-w-xl leading-relaxed text-foreground/70">{BRAND.tagline}</p>

        <div className="mt-10 grid gap-8 border-t border-foreground/20 pt-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className={HEADING}>Platform</p>
            <nav className="mt-4 space-y-2 text-sm">
              {APP_LINKS.map(({ label, to }) => (
                <Link key={to} to={to} className={LINK}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
          <div>
            <p className={HEADING}>Explore</p>
            <nav className="mt-4 space-y-2 text-sm">
              {NAV_LINKS.map(({ label, to }) => (
                <Link key={to} to={to} className={LINK}>
                  {label}
                </Link>
              ))}
              <Link to="/#faq" className={LINK}>
                Questions
              </Link>
            </nav>
          </div>
          <div>
            <p className={HEADING}>Your account</p>
            <nav className="mt-4 space-y-2 text-sm">
              <Link to="/login" className={LINK}>
                Log in
              </Link>
              <Link to="/signup" className={LINK}>
                Sign up
              </Link>
              <Link to="/profile" className={LINK}>
                Profile
              </Link>
              <Link to="/notifications" className={LINK}>
                Notifications
              </Link>
              <Link to="/admin" className={LINK}>
                Admin
              </Link>
            </nav>
          </div>
          <div>
            <p className={HEADING}>About this site</p>
            <nav className="mt-4 space-y-2 text-sm">
              <Link to="/privacy-policy" className={LINK}>
                Privacy Policy
              </Link>
              <Link to="/accessibility-statement" className={LINK}>
                Accessibility Statement
              </Link>
              <Link to="/server" className={LINK}>
                Server connection
              </Link>
            </nav>
            <p className="mt-6 flex items-center gap-3 text-sm text-muted-foreground">
              <Copyright className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Built on Base44</span>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}