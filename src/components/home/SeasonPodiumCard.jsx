import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Crown, Loader2, Trophy } from "lucide-react";

// Season podium for the Home page: the top three of a group's season ladder, with a
// tab per group so each group crowns its own 1st, 2nd and 3rd.
const STEP = [
  { key: 2, block: "from-slate-300 to-slate-500", ring: "ring-slate-300", medal: "bg-slate-300 text-slate-800", height: "h-20", label: "2nd" },
  { key: 1, block: "from-yellow-300 to-amber-500", ring: "ring-yellow-300", medal: "bg-yellow-300 text-amber-900", height: "h-28", label: "1st" },
  { key: 3, block: "from-orange-400 to-orange-600", ring: "ring-orange-400", medal: "bg-orange-400 text-white", height: "h-16", label: "3rd" },
];

const initials = (name) =>
  String(name || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

export default function SeasonPodiumCard() {
  const [groups, setGroups] = useState(null);
  const [picked, setPicked] = useState(1);
  // The wrap stays hidden until the night is done: it appears once every game on
  // tonight's draw has a score, or at 10 PM — whichever comes first.
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    const now = new Date();
    const sydney = (opts) => new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", ...opts }).format(now);
    const today = sydney({ year: "numeric", month: "2-digit", day: "2-digit" });
    const hour = Number(sydney({ hour: "2-digit", hourCycle: "h23" }));

    // The wrap belongs to the season that just finished: it appears once that
    // night's games are all scored (or at 10 PM that night), and stands until a
    // later night is drawn for the next season.
    (async () => {
      const page = await base44.entities.DrawNight.list({ sort: "-date", limit: 10 });
      const latestDate = String((page?.items || []).find((d) => !d.archived)?.date || "");
      if (!latestDate || latestDate < today) {
        setUnlocked(true);
        return;
      }
      if (latestDate > today) {
        setUnlocked(false);
        return;
      }
      if (hour >= 22) {
        setUnlocked(true);
        return;
      }
      const res = await base44.functions.invoke("getNightProgress", {});
      const night = res.data || {};
      setUnlocked(Boolean(night.active && night.totalGames > 0 && night.scoredGames >= night.totalGames));
    })().catch(() => setUnlocked(false));
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    base44.functions
      .invoke("getAppStandings", {})
      .then((res) => setGroups(res.data?.groups || {}))
      .catch(() => setGroups({}));
  }, [unlocked]);

  // One ladder per group, already sorted by the server (points, then points diff).
  const ladders = useMemo(
    () =>
      Object.entries(groups || {})
        .map(([label, rows]) => ({ num: Number(String(label).match(/\d+/)?.[0]) || 0, rows: rows || [] }))
        .filter((g) => g.num)
        .sort((a, b) => a.num - b.num),
    [groups]
  );

  const ladder = ladders.find((g) => g.num === picked) || ladders[0];
  const top = (ladder?.rows || []).filter((r) => Number(r.gp) > 0).slice(0, 3);

  if (!unlocked) return null;

  return (
    <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-slate-800 to-slate-900 p-4 shadow-xl">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-yellow-400/20">
          <Trophy className="h-4 w-4 text-yellow-300" />
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-bold text-white">Season podium</h2>
          <p className="text-[10px] text-slate-400">Top three of each group's ladder</p>
        </div>
        <Crown className="h-4 w-4 text-yellow-400" />
      </div>

      {groups === null ? (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
          <Loader2 className="h-3 w-3 animate-spin" /> Counting the season…
        </p>
      ) : !ladders.length ? (
        <p className="mt-4 text-xs text-slate-400">No scored games yet this season.</p>
      ) : (
        <>
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {ladders.map((g) => (
              <button
                key={g.num}
                onClick={() => setPicked(g.num)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                  g.num === (ladder?.num ?? picked)
                    ? "bg-yellow-400 text-slate-900"
                    : "bg-white/10 text-slate-300 hover:bg-white/20"
                }`}
              >
                Group {g.num}
              </button>
            ))}
          </div>

          {!top.length ? (
            <p className="mt-4 text-xs text-slate-400">No scored games in Group {ladder?.num} yet.</p>
          ) : (
            <div className="mt-4 flex items-end justify-center gap-2">
              {STEP.map((step) => {
                const player = top[step.key - 1];
                if (!player) return <div key={step.key} className="flex-1" />;
                return (
                  <div key={step.key} className="flex flex-1 flex-col items-center">
                    <div className={`flex h-12 w-12 items-center justify-center rounded-full bg-slate-700 text-sm font-bold text-white ring-2 ${step.ring}`}>
                      {initials(player.player)}
                    </div>
                    <p className="mt-1.5 w-full truncate text-center text-xs font-bold text-white">{player.player}</p>
                    <div className={`mt-1.5 flex w-full flex-col items-center justify-center rounded-t-lg bg-gradient-to-b ${step.block} ${step.height}`}>
                      <span className={`mt-1 rounded-full px-1.5 text-[10px] font-bold ${step.medal}`}>{step.label}</span>
                      <span className="mt-1 text-sm font-extrabold text-slate-900">{player.ladderPts}</span>
                      <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-900/70">pts</span>
                    </div>
                    <p className="text-[10px] text-slate-400">{player.wins}W · {player.losses}L</p>
                  </div>
                );
              })}
            </div>
          )}

          <Link to="/leaderboard?tab=points" className="mt-3 block text-center text-[11px] font-semibold text-yellow-300 hover:underline">
            Full season ladder →
          </Link>
        </>
      )}
    </div>
  );
}