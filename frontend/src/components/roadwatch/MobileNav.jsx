import { useState } from "react";
import { Link } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import { APP_LINKS, NAV_LINKS } from "@/content/roadwatch";

const ITEM = "whitespace-nowrap rounded-full px-5 py-3 hover:bg-hero-foreground/10";
const GROUP = "px-5 pb-1 pt-4 text-xs font-semibold uppercase tracking-[.16em] text-hero-foreground/50";

export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated, user, logout } = useAuth();
  const close = () => setOpen(false);

  return (
    <div className="relative h-full lg:hidden">
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-full w-12 items-center justify-center rounded-full text-hero-foreground"
      >
        {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
      </button>

      {open ? (
        <nav className="absolute right-0 top-[calc(100%+12px)] grid max-h-[70svh] min-w-56 gap-0.5 overflow-y-auto rounded-[24px] bg-foreground/90 p-2 text-sm font-medium text-hero-foreground shadow-lg backdrop-blur-md">
          <p className={GROUP}>RoadWatch</p>
          {APP_LINKS.map(({ label, to }) => (
            <Link key={to} to={to} onClick={close} className={ITEM}>
              {label}
            </Link>
          ))}
          <p className={GROUP}>On this page</p>
          {NAV_LINKS.map(({ label, to }) => (
            <Link key={to} to={to} onClick={close} className={ITEM}>
              {label}
            </Link>
          ))}
          <div className="mt-2 border-t border-hero-foreground/15 pt-2">
            {isAuthenticated ? (
              <>
                <Link to="/profile" onClick={close} className={ITEM}>
                  {user?.full_name || "Profile"}
                </Link>
                <Link to="/notifications" onClick={close} className={ITEM}>
                  Notifications
                </Link>
                <Link to="/admin" onClick={close} className={ITEM}>
                  Admin
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    close();
                    logout();
                  }}
                  className={`${ITEM} flex w-full items-center gap-2 text-left`}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={close} className={ITEM}>
                  Log in
                </Link>
                <Link to="/signup" onClick={close} className={ITEM}>
                  Sign up
                </Link>
              </>
            )}
          </div>
        </nav>
      ) : null}
    </div>
  );
}