import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { UserX } from "lucide-react";
import { getCurrentMember } from "@/lib/currentMember";

const REGISTRATION_URL = "https://www.revolutionise.com.au/awba/registration";

// Confirms against the member records whether this login is still an active
// member for the season — the committee can switch it off after they signed in.
export default function MembershipNotice() {
  const [active, setActive] = useState(() => getCurrentMember()?.active !== false);

  useEffect(() => {
    const member = getCurrentMember();
    if (!member?.bv_member) return;
    base44.functions
      .invoke("verifyMember", { memberId: member.bv_member })
      .then((res) => {
        if (!res.data?.valid) return;
        const isActive = res.data.member?.active !== false;
        setActive(isActive);
        try {
          const saved = JSON.parse(localStorage.getItem("awba_member") || "null");
          if (saved) localStorage.setItem("awba_member", JSON.stringify({ ...saved, active: isActive }));
        } catch {
          // Storage unavailable — the banner still shows from this visit.
        }
      })
      .catch(() => {});
  }, []);

  if (active) return null;

  return (
    <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 p-3">
      <div className="flex items-start gap-2">
        <UserX className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-bold text-amber-200 leading-tight">Not an active member</p>
          <p className="text-[11px] text-amber-100/80 leading-snug mt-0.5">
            Your membership isn't active for the new season, so booking sessions is turned off. Register, and the committee will switch you back on.
          </p>
          <button
            onClick={() => window.open(REGISTRATION_URL, "_blank")}
            className="mt-2 rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-bold text-slate-900 hover:bg-amber-300"
          >
            Register for the new season
          </button>
        </div>
      </div>
    </div>
  );
}