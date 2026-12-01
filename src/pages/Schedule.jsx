import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Eye, EyeOff, Loader2, Printer, Save, Swords, Trash2 } from "lucide-react";
import PageBanner from "@/components/PageBanner";
import NightGroupsTable from "@/components/schedule/NightGroupsTable";
import NetScheduleTable from "@/components/schedule/NetScheduleTable";
import ScheduleAdminControls from "@/components/schedule/ScheduleAdminControls";
import NetAssignmentRow from "@/components/schedule/NetAssignmentRow";
import JuniorScheduleGuard from "@/components/schedule/JuniorScheduleGuard";
import useJuniorScheduleProtection from "@/components/schedule/useJuniorScheduleProtection";
import { shuffleNets, swapNets } from "@/lib/netAssign";
import SpreadsheetModeCard from "@/components/admin/SpreadsheetModeCard";
import PlayerCourts from "@/components/schedule/PlayerCourts";
import UniqueGamesStatus from "@/components/schedule/UniqueGamesStatus";
import DrawReviewCard from "@/components/schedule/DrawReviewCard";
import { scheduleUniqueness, uniquenessMessage } from "@/lib/scheduleUniqueness";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { swapPlayer, swapInGame, todayIso, RANDOM_SCOPE } from "@/lib/nightDraw";
import ReplacePlayerDialog from "@/components/schedule/ReplacePlayerDialog";
import AddSinglesPlayerDialog from "@/components/schedule/AddSinglesPlayerDialog";
import AmericanDoublesDialog from "@/components/admin/AmericanDoublesDialog";
import SinglesNetsDialog from "@/components/schedule/SinglesNetsDialog";
import FourthGameDialog from "@/components/schedule/FourthGameDialog";
import SchedulePdfExport from "@/components/schedule/SchedulePdfExport";
import { repairSchedule } from "@/lib/repairSchedule";
import { drawEdits, loadDrawNight, updateDrawNight } from "@/lib/drawPersistence";
import { appRatingMap } from "@/lib/appRatingMap";
import { getCurrentMember } from "@/lib/currentMember";
import { toast } from "sonner";

const PRINT_CSS = `@media print {
  @page { size: A4; margin: 8mm; }
  body { background: #fff !important; }
  .no-print { display: none !important; }
  .fixed.bottom-0 { display: none !important; }
  .pb-16 { padding-bottom: 0 !important; }
  .print-plain * { color: #000 !important; }
  .print-plain table { border-collapse: collapse !important; }
  .print-plain .break-inside-avoid { break-inside: avoid; }
}`;

const auDate = (value) => {
  const parts = String(value || "").split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(value || "");
};

export default function Schedule() {
  const [date, setDate] = useState(
    () => new URLSearchParams(window.location.search).get("date") || todayIso()
  );
  const [record, setRecord] = useState(null);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [picked, setPicked] = useState(null);
  const [pickedRound, setPickedRound] = useState(null);
  const [pending, setPending] = useState(null);
  const [scope, setScope] = useState(-2);
  const [scopeBusy, setScopeBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [showSingles, setShowSingles] = useState(false);
  const [showAmerican, setShowAmerican] = useState(false);
  const [showSinglesNets, setShowSinglesNets] = useState(false);
  const [showFourth, setShowFourth] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [ratings, setRatings] = useState({});
  const [publishing, setPublishing] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const isAdmin = getCurrentMember()?.is_admin === true;
  const juniorSafety = useJuniorScheduleProtection(record);

  // Pair totals shown beside every pair, so the balance of each game is visible.
  useEffect(() => {
    appRatingMap().then(setRatings).catch(() => {});
  }, []);

  useEffect(() => {
    base44.entities.DrawNight.list({ sort: "-date", limit: 24 })
      .then((page) => setRecent((page.items || []).filter((n) => !n.archived).slice(0, 12)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadDrawNight(date)
      .then((saved) => {
        if (!alive) return;
        setRecord(saved);
        setDirty(false);
        setPicked(null);
        setPickedRound(null);
        setScope(saved?.pairing_scope ?? (saved?.variant === "unique" ? -2 : saved ? 1 : -2));
      })
      .catch(() => alive && setRecord(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [date, reloadTick]);

  // Coming back to this tab after the night was drawn somewhere else (the Sessions page)
  // should show that draw, not the copy loaded when the page first opened. Unsaved edits
  // are never thrown away.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !dirty && !saving) setReloadTick((n) => n + 1);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [dirty, saving]);

  // Tap a player and their name lights up in every game. Tapping a second player asks
  // whether the trade is for the one game the two share or for the whole night.
  const pick = (name, match) => {
    if (!record || !isAdmin) return;
    if (picked === name) {
      setPicked(null);
      setPickedRound(null);
      return;
    }
    if (!picked) {
      setPicked(name);
      setPickedRound(match ? Number(match.game) : null);
      return;
    }
    setPending({ a: picked, b: name, round: match ? Number(match.game) : pickedRound });
    setPicked(null);
    setPickedRound(null);
  };

  // Nothing moves until the admin picks, so a stray second tap can't change the night.
  // One game trades the two players' places in the single round they share; all games
  // trades them everywhere they appear.
  const confirmSwap = (mode) => {
    if (!pending) return;
    try {
      let next;
      if (mode === "one") {
        const plays = (m, name) => [...(m.team1 || []), ...(m.team2 || [])].includes(name);
        const shared = [...new Set((record.matches || [])
          .filter((m) => plays(m, pending.a))
          .map((m) => Number(m.game)))]
          .filter((g) => (record.matches || []).some((m) => Number(m.game) === g && plays(m, pending.b)));
        const round = shared.includes(pending.round) ? pending.round : shared[0];
        const source = (record.matches || []).find((m) => Number(m.game) === round && plays(m, pending.a));
        if (round == null || !source) {
          toast.error(`${pending.a} and ${pending.b} don't share a game — choose All games.`);
          setPending(null);
          return;
        }
        next = swapInGame(record, pending.a, pending.b, source.net, round);
      } else {
        next = swapPlayer(record, pending.a, pending.b);
      }
      juniorSafety.assertSafe(next);
      setRecord(next);
      setDirty(true);
    } catch (error) {
      toast.error(error.message);
    }
    setPending(null);
  };

  // The review card offers a closer split for one game. Only that game's two teams
  // change, so the rest of the night is left exactly as the admin arranged it.
  const applySplit = (row) => {
    if (!record || !row?.better) return;
    const next = {
      ...record,
      matches: (record.matches || []).map((m) =>
        Number(m.net) === Number(row.net) && Number(m.game) === Number(row.game)
          ? { ...m, team1: row.better.team1, team2: row.better.team2 }
          : m
      ),
    };
    try {
      juniorSafety.assertSafe(next);
      setRecord(next);
      setDirty(true);
      toast.success(`Game ${row.game} on Net ${row.net} split closer — press Save to keep it.`);
    } catch (error) {
      toast.error(error.message);
    }
  };

  // A pair who met once too often is broken by one swap between two games of the
  // same round — nobody gains or loses a game, and no other court moves.
  const applyRepeatSwap = (move) => {
    if (!record || !move) return;
    const low = (n) => String(n || "").trim().toLowerCase();
    const swap = (names) =>
      (names || []).map((n) => (low(n) === low(move.a) ? move.b : low(n) === low(move.b) ? move.a : n));
    const next = {
      ...record,
      matches: (record.matches || []).map((m, i) =>
        i === move.indexA || i === move.indexB ? { ...m, team1: swap(m.team1), team2: swap(m.team2) } : m
      ),
    };
    try {
      juniorSafety.assertSafe(next);
      setRecord(next);
      setDirty(true);
      toast.success(`${move.label} — press Save to keep it.`);
    } catch (error) {
      toast.error(error.message);
    }
  };

  // A stand-in steps in: their games are re-formed (never the whole night), and the
  // junior safety rule is re-checked before anything is accepted.
  const applyPlayerChange = (next, message) => {
    if (!next) return false;
    try {
      juniorSafety.assertSafe(next);
      setRecord(next);
      setDirty(true);
      setPicked(null);
      setPickedRound(null);
      toast.success(message);
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    }
  };

  // A member joins a singles game as the partner of the player on their own, so that
  // game is played as doubles. The draw is already published, so the change is saved
  // straight away and every other game is left exactly as it was.
  const addSinglesPlayer = async (next) => {
    if (!next) return false;
    try {
      juniorSafety.assertSafe(next);
    } catch (error) {
      toast.error(error.message);
      return false;
    }
    try {
      const saved = await updateDrawNight(record, { matches: next.matches });
      setRecord((r) => ({ ...r, matches: saved.matches, updated_date: saved.updated_date }));
      toast.success("Player added — those games are doubles now and the published draw is updated.");
      return true;
    } catch (error) {
      reportSaveError(error);
      return false;
    }
  };

  // The nomination decides who plays the one-against-two games, so changing it re-pairs
  // the night straight away with the reach the admin already chose.
  const saveAmericanDoubles = async (names) => {
    if (!record) return;
    const next = { ...record, american_doubles: names };
    const repaired = await repairSchedule(next, scope);
    juniorSafety.assertSafe({ ...next, ...repaired });
    setRecord({ ...next, ...repaired });
    setDirty(true);
    setPicked(null);
    setPickedRound(null);
    // Keep the session's own list in step for the next time the night is drawn.
    base44.entities.Session.filter({ date })
      .then((page) => Promise.all((page.items || []).map((s) =>
        base44.entities.Session.update(s.id, { american_doubles: names })
      )))
      .catch(() => {});
  };

  // The night's last two groups can play American doubles or singles instead of ordinary
  // doubles. The rest of the night is re-paired exactly as it already was.
  const changeLastGroups = async (value) => {
    if (!record || scopeBusy) return;
    setScopeBusy(true);
    try {
      const next = { ...record, last_groups_format: value };
      const repaired = await repairSchedule(next, scope);
      setRecord({ ...next, ...repaired });
      setDirty(true);
      setPicked(null);
      setPickedRound(null);
      toast.success(
        value === "doubles"
          ? "The last two groups play ordinary doubles again — press Save to keep it."
          : `The last two groups now play ${value === "singles" ? "singles" : "American doubles"} — press Save to keep it.`
      );
    } catch (error) {
      toast.error(error.message || "Couldn't change the last two groups.");
    } finally {
      setScopeBusy(false);
    }
  };

  // The nets the admin picks share one block of players: those nets play doubles wherever
  // their players allow it, and singles only for the games a doubles four cannot fill.
  const saveSinglesNets = async (nets) => {
    if (!record || scopeBusy) return;
    setScopeBusy(true);
    try {
      const next = { ...record, singles_nets: nets };
      const repaired = await repairSchedule(next, scope);
      setRecord({ ...next, ...repaired });
      setDirty(true);
      setPicked(null);
      setPickedRound(null);
      toast.success(
        nets.length
          ? "Those nets now play doubles with singles only where needed — press Save to keep it."
          : "Singles games cleared — the nets are back as they were drawn."
      );
    } catch (error) {
      toast.error(error.message || "Couldn't change the singles games.");
    } finally {
      setScopeBusy(false);
    }
  };

  // Re-pair the night with a different reach: each group of eight on its own, or any
  // player from 16 or 24 paired with any other and every round balanced across them.
  // The group list is the admin's own arrangement, so a re-pair keeps whatever players
  // were swapped into each group and only rebuilds the games.
  const changeScope = async (value, { resetOrder = false } = {}) => {
    if (!record || scopeBusy) return;
    setScopeBusy(true);
    try {
      // A short format for the last two groups only applies to a unique draw, so any
      // other pairing method puts them back on ordinary doubles.
      const target = { ...record, last_groups_format: value === -2 ? record.last_groups_format : "doubles" };
      const next = await repairSchedule(target, value, { resetOrder });
      setRecord((r) => ({ ...r, ...next, last_groups_format: target.last_groups_format }));
      setScope(value);
      setDirty(true);
      setPicked(null);
      setPickedRound(null);
      toast.success(
        resetOrder
          ? "Group list reset to rating order and re-paired — press Save to keep it."
          : value === -2
          ? uniquenessMessage(scheduleUniqueness(next))
          : value >= RANDOM_SCOPE
          ? "Re-paired: anyone can partner anyone across the whole night, every game still balanced."
          : value === 0
          ? "Re-paired: Games 1 and 3 in the group, Game 2 with a group two levels down."
          : value === -1
          ? "Re-paired: Games 1 and 2 in the group, Game 3 with a group four levels down."
          : "Re-paired within each group — your group list is kept."
      );
    } catch (error) {
      toast.error(error.message || "Couldn't re-pair the schedule.");
    } finally {
      setScopeBusy(false);
    }
  };

  // Any manual swaps of whole-night places are dropped: the groups go back to strongest
  // to weakest and the night is paired again from that list.
  const resetList = () => changeScope(scope, { resetOrder: true });

  // Nets can be reshuffled for the week, or two groups can trade theirs, so nobody
  // plays the same net every week.
  const shuffleNetNumbers = () => {
    setRecord((r) => (r ? shuffleNets(r) : r));
    setDirty(true);
    toast.success("Nets reshuffled — press Save to keep it.");
  };

  const tradeNets = (a, b) => {
    setRecord((r) => (r ? swapNets(r, a, b) : r));
    setDirty(true);
  };

  const reportSaveError = (error) => {
    toast.error(error.message || "Couldn't save the schedule.", {
      duration: 10000,
      action: error.code === "DRAW_CHANGED" ? {
        label: "Load saved draw",
        onClick: () => setReloadTick((n) => n + 1),
      } : undefined,
    });
  };

  const save = async () => {
    if (!record || loading || saving || publishing || scopeBusy) return false;
    setSaving(true);
    try {
      juniorSafety.assertSafe(record);
      const saved = await updateDrawNight(record, drawEdits(record));
      setRecord(saved);
      setDirty(false);
      toast.success("Schedule saved.");
      return saved;
    } catch (error) {
      reportSaveError(error);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Printing and the PDF both save first, so the sheet on paper can never be a pairing
  // the app never stored.
  const printSheet = async () => {
    if (!record || saving) return;
    if (await save()) window.print();
  };

  // A draw is a draft until it is published: only then do players see their games
  // in Match Details and can enter scores.
  const isDraft = record?.published === false;

  const togglePublish = async () => {
    if (!record || loading || saving || publishing || scopeBusy) return;
    const next = isDraft;
    setPublishing(true);
    try {
      if (next) juniorSafety.assertSafe(record);
      // Publish the displayed games and the visibility flag in the same write.
      const saved = await updateDrawNight(record, next
        ? { ...drawEdits(record), published: true }
        : { published: false });
      if (next) {
        setRecord(saved);
        setDirty(false);
      } else {
        setRecord((r) => ({ ...r, published: false, updated_date: saved.updated_date }));
      }
      toast.success(next ? "Draw saved and published — players can see these games now." : "Draw unpublished — hidden from players again.");
    } catch (error) {
      reportSaveError(error);
    } finally {
      setPublishing(false);
    }
  };

  const deleteDraw = async () => {
    if (!record) return;
    setDeleting(true);
    try {
      // Deleting the draw hides it everywhere: an archived draw is left out of the
      // Schedule, Match Details and Results, so no games linger without a draw.
      await updateDrawNight(record, { archived: true });
      setRecent((list) => list.filter((n) => n.id !== record.id));
      setRecord(null);
      setDirty(false);
      setPicked(null);
      setPickedRound(null);
      setConfirmDelete(false);
      toast.success("Draw deleted — its games are gone from Match Details too.");
    } catch (error) {
      reportSaveError(error);
    } finally {
      setDeleting(false);
    }
  };

  const totalPlayers = (record?.groups || []).reduce((n, g) => n + (g.players || []).length, 0);



  return (
    <div className="min-h-screen bg-slate-900 text-white p-4 pb-20 print:p-0 print:pb-0 print:min-h-0">
      <style>{PRINT_CSS}</style>
      <div className="max-w-6xl mx-auto space-y-4 print:max-w-none print:mx-0 print:w-full">
        <PageBanner className="h-14 mb-2 print:h-8 print:mb-1" />

        <div className="flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <Swords className="w-6 h-6 text-yellow-400" />
            <div>
              <h1 className="text-xl font-bold tracking-tight">Schedule</h1>
              <p className="text-xs text-slate-400">Groups, net numbers and pairings for the night</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <input
              type="date"
              value={date}
              disabled={saving || publishing || scopeBusy}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-white"
            />
            {/* The draw can be saved at any time while it is a draft, not only once
                something has been changed — the button stays in place and simply
                lights up when there is something new to keep. */}
            <Button
              size="sm"
              onClick={save}
              disabled={!record || loading || saving || publishing || scopeBusy}
              variant={dirty ? undefined : "secondary"}
              className={dirty ? "bg-yellow-500 hover:bg-yellow-400 text-slate-900 font-bold" : ""}
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1" />}
              Save draw
            </Button>
            {isAdmin && (
              <Button
                size="sm"
                onClick={togglePublish}
                disabled={!record || loading || saving || publishing || scopeBusy}
                className={isDraft ? "bg-green-500 hover:bg-green-400 text-slate-900 font-bold" : ""}
                variant={isDraft ? undefined : "secondary"}
              >
                {publishing
                  ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  : isDraft ? <Eye className="w-3.5 h-3.5 mr-1" /> : <EyeOff className="w-3.5 h-3.5 mr-1" />}
                {isDraft ? "Publish" : "Unpublish"}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={printSheet} disabled={!record || loading || saving || publishing || scopeBusy}>
              <Printer className="w-3.5 h-3.5 mr-1" /> Print
            </Button>
            <SchedulePdfExport
              record={record}
              date={date}
              dateLabel={auDate(date)}
              ratings={ratings}
              onBeforeExport={save}
              disabled={loading || saving || publishing || scopeBusy}
            />
            {isAdmin && (
              <Button size="sm" variant="destructive" onClick={() => setConfirmDelete(true)} disabled={!record}>
                <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
              </Button>
            )}
          </div>
        </div>

        {recent.length > 0 && (
          <div className="flex flex-wrap gap-1.5 no-print">
            {recent.map((n) => (
              <button
                key={n.id}
                onClick={() => setDate(n.date)}
                disabled={saving || publishing || scopeBusy}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                  n.date === date ? "bg-white text-slate-900" : "bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                {auDate(n.date)}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-6 h-6 animate-spin text-yellow-400" />
          </div>
        ) : !record ? (
          <div className="rounded-xl bg-slate-800 border border-slate-700 p-6 text-center space-y-2">
            <p className="text-sm text-slate-300">No draw saved for {auDate(date)}.</p>
            <p className="text-xs text-slate-500">
              Generate the draw from {isAdmin ? "the session's Schedule button" : "your session"} and save it — it appears here straight away.
            </p>
            <Link
              to={isAdmin ? "/admin/sessions" : "/bookings"}
              className="inline-block text-xs font-bold text-yellow-400 hover:underline"
            >
              Go to Sessions
            </Link>
          </div>
        ) : (
          <>
            {isDraft && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 p-3 text-xs text-amber-200 no-print">
                <span className="font-bold">Draft — players can't see this yet.</span> These games stay hidden in Match Details,
                and no scores can be entered, until you press <span className="font-bold">Publish</span>.
              </div>
            )}
            <p className="text-xs text-slate-400 no-print">
              {[record.title, record.time_label].filter(Boolean).join(" · ")}
              {record.title ? " · " : ""}
              {record.groups?.length || 0} groups · {totalPlayers} players ·{" "}
              {record.matches?.length || 0} matches
              {isAdmin && (
                <span className="text-slate-500">
                  {" · tap two players to swap them — you choose whether it's for one game or all games"}
                </span>
              )}
              {picked && (
                <span className="text-yellow-400 font-semibold">
                  {" · "}{picked} selected, now tap who to swap with
                </span>
              )}
            </p>

            {isAdmin && (
              <JuniorScheduleGuard record={record} safety={juniorSafety} onRepaired={(next) => {
                setRecord((r) => ({ ...r, ...next }));
                setScope(next.pairing_scope);
                setDirty(false);
                setPicked(null);
                setPickedRound(null);
              }} />
            )}
            {isAdmin && (
              <ScheduleAdminControls
                scope={scope}
                busy={scopeBusy || saving || publishing || loading}
                onScope={changeScope}
                onRepair={() => changeScope(scope)}
                onResetList={resetList}
                onReplacePlayer={() => setShowReplace(true)}
                onAddSingles={record.published === false ? null : () => setShowSingles(true)}
                onAmericanDoubles={() => setShowAmerican(true)}
                americanCount={(record.american_doubles || []).length}
                lastFormat={record.last_groups_format || "doubles"}
                onLastFormat={changeLastGroups}
                lastFormatLocked={scope !== -2}
                singlesNets={record.singles_nets || []}
                onSinglesNets={() => setShowSinglesNets(true)}
                onFourthGame={() => setShowFourth(true)}
                fourthCount={(record.extra_games || []).length}
              />
            )}
            {isAdmin && (
              <DrawReviewCard
                record={record}
                ratings={ratings}
                onApplySplit={applySplit}
                onApplySwap={applyRepeatSwap}
              />
            )}
            {isAdmin && (
              <NetAssignmentRow
                groups={record.groups || []}
                onShuffle={shuffleNetNumbers}
                onSwap={tradeNets}
              />
            )}
            {isAdmin && <SpreadsheetModeCard />}
            {(record.variant === "unique" || scope === -2) && <UniqueGamesStatus record={record} />}
            <div className="print-plain space-y-4 print:space-y-1">
              <h2 className="hidden print:flex justify-between text-sm font-black">
                <span>SCHEDULE - {[record.title, record.time_label ? `(${record.time_label})` : ""].filter(Boolean).join(" ")}</span>
                <span>{auDate(date)}</span>
              </h2>
              <div className="no-print">
                <NightGroupsTable
                  groups={record.groups || []}
                  picked={picked}
                  onPick={isAdmin && !saving && !publishing && !scopeBusy ? pick : null}
                />
              </div>
              <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-start print:flex-col print:gap-1.5">
                <div className="flex-1 min-w-0">
                  <NetScheduleTable
                    matches={record.matches || []}
                    picked={picked}
                    onPick={isAdmin && !saving && !publishing && !scopeBusy ? pick : null}
                    ratings={ratings}
                  />
                </div>
                <PlayerCourts
                  matches={record.matches || []}
                  className="hidden lg:block print:block w-full lg:w-52 shrink-0"
                />
              </div>
            </div>
          </>
        )}
      </div>

      <AlertDialog open={!!pending} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent className="no-print">
          <AlertDialogHeader>
            <AlertDialogTitle>Swap these two players?</AlertDialogTitle>
            <AlertDialogDescription>
              {pending
                ? `${pending.a} and ${pending.b} can trade places in the one game they share, or everywhere they play tonight. Nothing is saved until you press Save.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPending(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-secondary text-secondary-foreground hover:bg-secondary/80"
              onClick={() => confirmSwap("one")}
            >
              One game
            </AlertDialogAction>
            <AlertDialogAction onClick={() => confirmSwap("all")}>All games</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {showReplace && record && (
        <ReplacePlayerDialog
          record={record}
          onApply={applyPlayerChange}
          onClose={() => setShowReplace(false)}
        />
      )}

      {showAmerican && record && (
        <AmericanDoublesDialog
          initial={record.american_doubles || []}
          players={[...new Set((record.groups || []).flatMap((g) => g.players || []))]}
          onSave={saveAmericanDoubles}
          onClose={() => setShowAmerican(false)}
          onSaved={() => {}}
        />
      )}

      {showSinglesNets && record && (
        <SinglesNetsDialog
          record={record}
          onSave={saveSinglesNets}
          onClose={() => setShowSinglesNets(false)}
        />
      )}

      {showFourth && record && (
        <FourthGameDialog
          record={record}
          onSaved={(extra) => setRecord((r) => ({ ...r, ...extra }))}
          onClose={() => setShowFourth(false)}
        />
      )}

      {showSingles && record && (
        <AddSinglesPlayerDialog
          record={record}
          onApply={addSinglesPlayer}
          onClose={() => setShowSingles(false)}
        />
      )}

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(false)}>
        <AlertDialogContent className="no-print">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the draw for {auDate(date)}?</AlertDialogTitle>
            <AlertDialogDescription>
              The groups and pairings for this night will be removed, and its games will no longer appear in Match Details or Results. Scores already entered are kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={deleteDraw} disabled={deleting}>
              {deleting ? "Removing…" : "Remove draw"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}