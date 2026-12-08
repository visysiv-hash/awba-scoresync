import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Crown, Loader2, Trophy } from "lucide-react";

// Season podium for the Home page: the three players with the most ladder points
// across the whole season. Each group's ladder is added up per player, so someone
// who moved between groups still carries every point they earned.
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

  useEffect(() => {
    base44.functions
      .invoke("getAppStandings", {})
      .then((res) => setGroups(res.data?.groups || {}))
      .catch(() => setGroups({}));
  }, []);

  const podium = useMemo(() => {
    const totals = {};
    for (const [label, rows] of Object.entries(groups || {})) {
      const groupNum = Number(String(label).match(/\d+/)?.[0]) || null;
      for (const row of rows || []) {
        const key = String(row.player || "").trim().toLowerCase();
        if (!key) continue;
        const t = totals[key] || (totals[key] = { player: row.player, gp: 0, wins: 0, losses: 0, pts: 0, diff: 0, group: groupNum });
        t.gp += Number(row.gp) || 0;
        t.wins += Number(row.wins) || 0;
        t.losses += Number(row.losses) || 0;
        t.pts += Number(row.ladderPts) || 0;
        t.diff += Number(row.diff) || 0;
        if (groupNum && (!t.group || groupNum < t.group)) t.group = groupNum;
      }
    }
    return Object.values(totals)
      .filter((t) => t.gp > 0)
      .sort((a, b) => b.pts - a.pts || b.diff - a.diff)
      .slice(0, 3);
  }, [groups]);

  return (
    <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-slate-800 to-slate-900 p-4 shadow-xl">
      <div className="flex items-center gap-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-yellow-400/20">
          <Trophy className="h-4 w-4 text-yellow-300" />
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-bold text-white">Season podium</h2>
          <p className="text-[10px] text-slate-400">Most ladder points across the season</p>
        </div>
        <Crown className="h-4 w-4 text-yellow-400" />
      </div>

      {groups === null ? (
        <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
          <Loader2 className="h-3 w-3 animate-spin" /> Counting the season…
        </p>
      ) : !podium.length ? (
        <p className="mt-4 text-xs text-slate-400">No scored games yet this season.</p>
      ) : (
        <>
          <div className="mt-4 flex items-end justify-center gap-2">
            {STEP.map((step) => {
              const player = podium[step.key - 1];
              if (!player) return <div key={step.key} className="flex-1" />;
              return (
                <div key={step.key} className="flex flex-1 flex-col items-center">
                  <div className={`flex h-12 w-12 items-center justify-center rounded-full bg-slate-700 text-sm font-bold text-white ring-2 ${step.ring}`}>
                    {initials(player.player)}
                  </div>
                  <p className="mt-1.5 w-full truncate text-center text-xs font-bold text-white">{player.player}</p>
                  <p className="text-[10px] text-slate-400">Group {player.group ?? "—"}</p>
                  <div className={`mt-1.5 flex w-full flex-col items-center justify-center rounded-t-lg bg-gradient-to-b ${step.block} ${step.height}`}>
                    <span className={`mt-1 rounded-full px-1.5 text-[10px] font-bold ${step.medal}`}>{step.label}</span>
                    <span className="mt-1 text-sm font-extrabold text-slate-900">{player.pts}</span>
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-slate-900/70">pts</span>
                  </div>
                  <p className="text-[10px] text-slate-400">{player.wins}W · {player.losses}L</p>
                </div>
              );
            })}
          </div>
          <Link to="/leaderboard?tab=points" className="mt-3 block text-center text-[11px] font-semibold text-yellow-300 hover:underline">
            Full season ladder →
          </Link>
        </>
      )}
    </div>
  );
}