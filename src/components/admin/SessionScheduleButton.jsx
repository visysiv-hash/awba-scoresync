import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Loader2, Swords } from "lucide-react";
import { toast } from "sonner";
import { buildNightDraw, toRecord } from "@/lib/nightDraw";
import { memberGenders } from "@/lib/memberGenders";
import { memberDobs, isJunior } from "@/lib/memberDob";
import { lookupName } from "@/lib/nameMatch";
import { loadDrawNight } from "@/lib/drawPersistence";

// Builds the night's draw from a session's confirmed bookings (plus the waitlist
// when the admin allows it) and saves it to the Schedule for that session's date.
export default function SessionScheduleButton({ session, players, americanDoubles = [] }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const build = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Schedule opens the saved night. Only the explicit Re-pair tool may rebuild it.
      if (await loadDrawNight(session.date)) {
        navigate(`/schedule?date=${session.date}`);
        return;
      }
      if (!players.length) {
        toast.error("No players to schedule.");
        return;
      }
      const [res, genders, dobs] = await Promise.all([
        base44.functions.invoke("getAppRatings", {}),
        memberGenders().catch(() => ({})),
        memberDobs(session.date, players),
      ]);
      const ratings = {};
      const baseGroups = {};
      for (const p of res.data?.players || []) {
        ratings[String(p.player).toLowerCase()] = p.rating;
        if (p.baseGroup != null) baseGroups[String(p.player).toLowerCase()] = Number(p.baseGroup);
      }
      for (const [name, group] of Object.entries(res.data?.baseGroups || {})) {
        if (baseGroups[name] === undefined && group) baseGroups[name] = Number(group);
      }

      const list = players.map((name) => ({
        name,
        rating: lookupName(ratings, name) ?? null,
        baseGroup: lookupName(baseGroups, name) ?? null,
        gender: genders[String(name).toLowerCase()] || null,
        junior: isJunior(dobs[String(name).trim().toLowerCase()], new Date(`${session.date}T12:00:00`)),
      }));
      // The nomination tells the draw who may play singles and American doubles; it is
      // saved with the night so re-pairing it later keeps the same players in those games.
      const nominated = americanDoubles.filter((name) =>
        list.some((p) => p.name.toLowerCase() === String(name).toLowerCase())
      );
      const payload = toRecord(buildNightDraw(list, { americanDoubles: nominated }), session.date, {
        title: session.title,
        time_label: [session.start_time, session.end_time].filter(Boolean).join(" – "),
        american_doubles: nominated,
      });

      // Another admin may have saved while the new draw was being prepared.
      if (!(await loadDrawNight(session.date))) {
        await base44.entities.DrawNight.create(payload);
        toast.success("Draw created as a draft — publish it when the night is ready.");
      }
      navigate(`/schedule?date=${session.date}`);
    } catch (e) {
      toast.error(e.message || "Couldn't create the draw.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="outline"
      className="h-7 text-xs gap-1"
      onClick={build}
      disabled={busy}
      title="Open the saved schedule, or create a draft if this night has no draw yet"
    >
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Swords className="w-3.5 h-3.5" />}
      Schedule
    </Button>
  );
}