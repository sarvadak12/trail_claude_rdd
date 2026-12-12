import { useEffect, useState } from "react";
import { LogOut, Loader2, RefreshCw } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import PageIntro from "@/components/roadwatch/PageIntro";
import StatTile from "@/components/roadwatch/StatTile";
import StateBlock from "@/components/roadwatch/StateBlock";
import MyReports from "@/components/roadwatch/MyReports";
import useApi from "@/hooks/useApi";
import { useAuth } from "@/lib/AuthContext";
import { getUserProfile, updateUserProfile } from "@/services/api";
import { formatDate } from "@/lib/roadwatch";

const FIELD =
  "w-full rounded-none border-0 border-b border-primary/40 bg-transparent px-0 py-3 text-sm outline-none transition-colors focus:border-primary focus:ring-0";
const TILES = [
  { key: "reports", label: "Reports submitted" },
  { key: "detections", label: "Detections linked to you" },
  { key: "resolved", label: "Reports resolved" },
];

export default function Profile() {
  const { user, logout } = useAuth();
  const { status, data, error, reload } = useApi(() => getUserProfile(), []);
  const [form, setForm] = useState({ name: "", phone: "", city: "" });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    if (status !== "success" || !data) return;
    setForm({
      name: data.name || user?.full_name || "",
      phone: data.phone || "",
      city: data.city || "",
    });
  }, [status, data, user]);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    setSaveError(null);
    try {
      await updateUserProfile(form);
      setSaved(true);
      reload();
    } catch (updateError) {
      setSaveError(updateError?.message || "Your profile could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const tiles = TILES.map((tile) => ({ ...tile, value: data ? data[tile.key] : null }));
  const hasStats = status === "success" && tiles.some((tile) => typeof tile.value === "number");

  return (
    <PageShell>
      <PageIntro
        label="Profile"
        title="Your RoadWatch account."
        description="Your signed-in details, your road activity and every report you have saved."
      />

      <div className="mt-12 grid gap-6 lg:grid-cols-[.85fr_1.15fr]">
        <div className="rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground sm:p-8">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary">
              {(user?.full_name || user?.email || "?").trim().charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{user?.full_name || "Signed in"}</p>
              <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
            </div>
          </div>

          <dl className="mt-8 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Account role</dt>
              <dd className="font-semibold">{user?.role || "user"}</dd>
            </div>
            {formatDate(data?.joinedAt) ? (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted-foreground">RoadWatch member since</dt>
                <dd className="font-semibold">{formatDate(data.joinedAt)}</dd>
              </div>
            ) : null}
          </dl>

          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-2 rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Log out
            </button>
            <button
              type="button"
              onClick={reload}
              className="inline-flex items-center gap-2 rounded-full border border-border px-6 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        <div className="rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground sm:p-8">
          <p className="text-sm font-semibold">Profile details</p>
          <p className="mt-2 text-sm text-muted-foreground">
            These details are stored by your RoadWatch backend, not in the page.
          </p>

          <form onSubmit={save} className="mt-6 grid gap-5 sm:grid-cols-2">
            <input
              aria-label="Display name"
              placeholder="Display name"
              className={FIELD}
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
            <input
              aria-label="Phone"
              placeholder="Phone (optional)"
              className={FIELD}
              value={form.phone}
              onChange={(event) => setForm({ ...form, phone: event.target.value })}
            />
            <input
              aria-label="City"
              placeholder="City (optional)"
              className={`${FIELD} sm:col-span-2`}
              value={form.city}
              onChange={(event) => setForm({ ...form, city: event.target.value })}
            />

            {saveError ? (
              <p className="rounded-[16px] bg-destructive/10 px-4 py-3 text-sm text-destructive sm:col-span-2">
                {saveError}
              </p>
            ) : null}
            {saved ? (
              <p className="rounded-[16px] bg-primary/10 px-4 py-3 text-sm text-primary sm:col-span-2">
                Your profile was saved.
              </p>
            ) : null}

            <button
              type="submit"
              disabled={saving}
              className="mt-2 inline-flex items-center justify-center gap-2 rounded-full bg-primary p-4 font-bold text-primary-foreground transition hover:scale-[1.02] disabled:opacity-60 sm:col-span-2"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                "Save changes"
              )}
            </button>
          </form>

          {status === "error" ? (
            <p className="mt-5 text-sm text-muted-foreground">
              {error?.kind === "unconfigured"
                ? "Connect your RoadWatch API to load and update profile details."
                : error?.message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-10">
        <p className="text-sm font-semibold">Your road activity</p>
        <div className="mt-5">
          {hasStats ? (
            <div className="grid gap-5 sm:grid-cols-3">
              {tiles.map((tile) => (
                <StatTile key={tile.key} label={tile.label} value={tile.value} />
              ))}
            </div>
          ) : (
            <StateBlock
              status={status}
              error={error}
              onRetry={reload}
              rows={3}
              emptyTitle="No activity has been returned yet."
              emptyText="Reports and detections linked to your account appear here."
            />
          )}
        </div>
      </div>

      <MyReports />
    </PageShell>
  );
}