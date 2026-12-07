import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Check, MapPin, ThumbsDown, ThumbsUp } from "lucide-react";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";
import { damageLabel, normalizeDamageKey } from "@/lib/roadwatch";
import { voteOnReport } from "@/services/api";

/* Public report card: road photo with the detected damage, condition, quality score,
   address, who reported it, and community Confirm / Dispute votes. */

export const VERIFY_MIN_VOTES = 5;
export const VERIFY_SHARE = 0.7;

export function communityState(votes) {
  const c = votes?.confirms || 0, d = votes?.disputes || 0, total = c + d;
  if (total >= VERIFY_MIN_VOTES && c / total >= VERIFY_SHARE) return "verified";
  if (total >= VERIFY_MIN_VOTES && d > c) return "disputed";
  return null;
}

const CONDITION = {
  Good:     { color: "#2f8f5b" },
  Fair:     { color: "#b58a12" },
  Poor:     { color: "#d0662a" },
  Critical: { color: "#c8372d" },
};
function conditionOf(score, category) {
  if (category && CONDITION[category]) return category;
  if (typeof score !== "number") return null;
  return score >= 80 ? "Good" : score >= 60 ? "Fair" : score >= 40 ? "Poor" : "Critical";
}

const BOX_COLOR = {
  pothole: "#e2483d", alligator_crack: "#e8842a", longitudinal_crack: "#e0b21f",
  transverse_crack: "#3f8fd8", other_corruption: "#8a6ad6",
};
const AVATAR = ["#2f6f4f", "#b5651d", "#3f6fb0", "#8a4fb0", "#b0434f", "#4f8a8a", "#6f7f2f", "#5b5b5b"];

function timeAgo(value) {
  const t = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(t)) return null;
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  if (d === 1) return "Yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 30) return `${Math.floor(d / 7)} ${d < 14 ? "week" : "weeks"} ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function ScoreRing({ score, color }) {
  const r = 25, C = 2 * Math.PI * r;
  const off = C * (1 - Math.max(0, Math.min(100, score)) / 100);
  return (
    <div className="absolute bottom-3 right-3 z-[2] grid h-[58px] w-[58px] place-items-center rounded-full bg-[rgba(10,28,18,.5)] text-white backdrop-blur-md">
      <svg viewBox="0 0 58 58" className="absolute inset-0" aria-hidden="true">
        <circle cx="29" cy="29" r={r} stroke="rgba(255,255,255,.2)" strokeWidth="4" fill="none" />
        <circle cx="29" cy="29" r={r} stroke={color} strokeWidth="4" fill="none" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={off} transform="rotate(-90 29 29)" />
      </svg>
      <div className="relative text-center leading-none">
        <b className="block text-lg tracking-tight">{Math.round(score)}</b>
        <small className="text-[9px] opacity-75">/100</small>
      </div>
    </div>
  );
}

export default function CommunityReportCard({ report, index = 0, onVoted }) {
  const [failed, setFailed] = useState(false);
  const [votes, setVotes] = useState(report.votes || { confirms: 0, disputes: 0, mine: 0 });
  const [busy, setBusy] = useState(false);
  const [voteError, setVoteError] = useState(null);

  const href = report.id ? `/reports/${report.id}` : null;
  const detections = report.detections || [];
  const boxed = detections.filter((d) => d.box);
  // Raw photo + our own boxes when we have them; otherwise the saved annotated image.
  const media = boxed.length && report.imageUrl ? report.imageUrl : (report.annotatedImageUrl || report.imageUrl);
  const drawBoxes = boxed.length > 0 && media === report.imageUrl;

  const score = typeof report.qualityScore === "number" ? report.qualityScore : null;
  const condition = conditionOf(score, report.qualityCategory);
  const color = condition ? CONDITION[condition].color : "#7a8a80";

  const title = report.location?.name || report.address || "Unnamed road";
  const street = report.address && report.address !== title ? report.address : null;
  const address = [street, street && report.city && street.includes(report.city) ? null : report.city]
    .filter(Boolean).join(", ") || (typeof report.location?.lat === "number"
      ? `${report.location.lat.toFixed(5)}, ${report.location.lng.toFixed(5)}` : "Location not shared");

  const counts = new Map();
  detections.forEach((d) => {
    const key = normalizeDamageKey(d.type) || String(d.type || "");
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  });
  const analysed = report.raw?.processing_status === "completed" && score !== null;

  const who = report.reporterName || "Anonymous";
  const initials = who.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  const when = timeAgo(report.createdAt);

  const total = votes.confirms + votes.disputes;
  const pct = total ? Math.round((100 * votes.confirms) / total) : 0;
  const state = communityState(votes);

  async function vote(value) {
    if (busy || !report.id) return;
    const next = votes.mine === value ? 0 : value;
    const prev = votes;
    // optimistic update
    const optimistic = { ...votes, mine: next };
    if (prev.mine === 1) optimistic.confirms -= 1;
    if (prev.mine === -1) optimistic.disputes -= 1;
    if (next === 1) optimistic.confirms += 1;
    if (next === -1) optimistic.disputes += 1;
    setVotes(optimistic); setBusy(true); setVoteError(null);
    try {
      const saved = await voteOnReport(report.id, next);
      if (saved && typeof saved.confirms === "number") { setVotes(saved); onVoted?.(report.id, saved); }
    } catch (err) {
      setVotes(prev);
      setVoteError(err?.message || "Could not save your vote.");
    } finally {
      setBusy(false);
    }
  }

  const btn = "flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[12.5px] font-semibold transition-[background,border-color,transform] active:scale-[.97] disabled:opacity-60";

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.04, 0.25), ease: [0.22, 1, 0.36, 1] }}
      className="group flex h-full flex-col overflow-hidden rounded-[22px] border border-border bg-card text-card-foreground transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-[3px] hover:border-primary/35 hover:shadow-[0_18px_40px_-22px_hsl(var(--primary)/.45)]"
    >
      {/* photo */}
      <Link to={href || "#"} className="relative block aspect-[4/3] overflow-hidden bg-muted" tabIndex={-1} aria-hidden="true">
        {media && !failed ? (
          <img src={media} alt="" loading="lazy" onError={() => setFailed(true)}
            className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04] ${state === "disputed" ? "grayscale-[.65]" : ""}`} />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/50"><EmptyRoad className="h-10 w-20" /></div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,rgba(8,22,14,.55))]" />
        {drawBoxes && !failed && state !== "disputed" && boxed.map((d, i) => {
          const key = normalizeDamageKey(d.type);
          const c = BOX_COLOR[key] || "#e2483d";
          return (
            <div key={i} className="absolute z-[1] rounded-md border-2" style={{
              left: `${d.box.x * 100}%`, top: `${d.box.y * 100}%`, width: `${d.box.w * 100}%`, height: `${d.box.h * 100}%`, borderColor: c }}>
              <span className="absolute -left-0.5 -top-0.5 whitespace-nowrap rounded-br-md rounded-tl-md px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ background: c }}>
                {damageLabel(d.type, d.label)}
              </span>
            </div>
          );
        })}
        {(condition || state === "disputed") && (
          <span className="absolute left-3 top-3 z-[2] flex items-center gap-1.5 rounded-full border border-white/25 bg-[rgba(10,28,18,.45)] py-1 pl-2 pr-2.5 text-xs font-bold text-white backdrop-blur-md">
            <span className="h-2 w-2 rounded-full" style={{ background: state === "disputed" ? "#d0662a" : color }} />
            {state === "disputed" ? "Disputed by community" : condition}
          </span>
        )}
        {score !== null && <ScoreRing score={score} color={color} />}
      </Link>

      {/* details */}
      <div className="flex flex-1 flex-col gap-2.5 px-4 pb-3 pt-3.5">
        <div>
          <Link to={href || "#"} className="block text-base font-semibold leading-tight tracking-tight hover:underline">{title}</Link>
          <p className="mt-1 flex items-start gap-1.5 text-[12.5px] leading-snug text-muted-foreground">
            <MapPin className="mt-px h-3.5 w-3.5 flex-none" aria-hidden="true" />{address}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {counts.size ? [...counts.entries()].map(([key, n]) => (
            <span key={key} className="rounded-full bg-muted px-2.5 py-0.5 text-[11.5px] font-semibold">
              {damageLabel(key)}{n > 1 ? ` ×${n}` : ""}
            </span>
          )) : analysed ? (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11.5px] font-semibold">No damage found</span>
          ) : report.damageType ? (
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11.5px] font-semibold">{damageLabel(report.damageType, report.rawDamageType)}</span>
          ) : null}
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold text-white" style={{ background: AVATAR[index % AVATAR.length] }}>
            {initials}
          </span>
          <span>{who}{when ? ` · ${when}` : ""}</span>
        </div>

        {/* community votes */}
        <div className="mt-auto border-t border-dashed border-border pt-2.5">
          <div className="mb-2 flex justify-between text-[11.5px] text-muted-foreground">
            <span>{total} {total === 1 ? "vote" : "votes"}</span>
            {state === "verified" && <span className="inline-flex items-center gap-1 font-bold text-[#2f8f5b]"><Check className="h-3 w-3" />Verified</span>}
            {state === "disputed" && <span className="font-bold text-[#d0662a]">Disputed</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => vote(1)} aria-pressed={votes.mine === 1}
              className={`${btn} ${votes.mine === 1 ? "border-[#2f8f5b] bg-[#2f8f5b]/10 text-[#2f8f5b]" : "border-border hover:bg-primary/5"}`}>
              <ThumbsUp className="h-[15px] w-[15px]" aria-hidden="true" />Confirm <b>{votes.confirms}</b>
            </button>
            <button type="button" disabled={busy} onClick={() => vote(-1)} aria-pressed={votes.mine === -1}
              className={`${btn} ${votes.mine === -1 ? "border-[#d0662a] bg-[#d0662a]/10 text-[#d0662a]" : "border-border hover:bg-primary/5"}`}>
              <ThumbsDown className="h-[15px] w-[15px]" aria-hidden="true" />Dispute <b>{votes.disputes}</b>
            </button>
          </div>
          <div className={`mt-2 h-1 overflow-hidden rounded ${total ? "bg-[#d0662a]/30" : "bg-muted"}`} title={total ? `${pct}% confirmed` : "No votes yet"}>
            <i className="block h-full rounded bg-[#2f8f5b] transition-[width] duration-300" style={{ width: `${total ? pct : 0}%` }} />
          </div>
          {voteError && <p className="mt-1.5 text-[11px] text-destructive">{voteError}</p>}
        </div>
      </div>

      {href && (
        <div className="border-t border-border px-4 py-2.5 text-xs">
          <Link to={href} className="font-bold text-primary hover:underline">View report →</Link>
        </div>
      )}
    </motion.article>
  );
}
