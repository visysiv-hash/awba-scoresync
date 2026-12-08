// Two preferences every pairing engine follows, wherever the night still allows it:
//
// 1. A women's pair never plays a mixed pair.
// 2. Inside a full group of eight every pair holds one of the top four and one of the
//    bottom four, so two of the group's strongest players are never partners.
//
// They are costs, not bans — a roster that cannot avoid them still gets a night's
// draw instead of an error.

const genderOf = (p) => String((p && p.gender) || "").trim().toLowerCase();
const isWoman = (p) => genderOf(p).startsWith("f");
const isMan = (p) => genderOf(p).startsWith("m");

export const womenPair = (team) =>
  team.length === 2 && team.every(isWoman);

export const mixedPair = (team) =>
  team.length === 2 && team.some(isWoman) && team.some(isMan);

// A women's pair on one side of the net and a mixed pair on the other. Genders that
// are not recorded never trigger it, so an incomplete member list changes nothing.
export const womenVsMixed = (teamA, teamB) =>
  (womenPair(teamA) && mixedPair(teamB)) || (womenPair(teamB) && mixedPair(teamA)) ? 1 : 0;

// Two partners from the same half of the same group. `half` is only set for a full
// group of eight ("<group>:top" or "<group>:bottom"), so a shorter group is untouched
// and two players from different groups are never treated as the same half.
export const sameHalf = (a, b) => Boolean(a && b && a.half && a.half === b.half);

// Stamp each player with the half of their group they sit in, strongest four first.
export const markHalves = (players, groupKey) => {
  const list = players || [];
  return list.map((p, i) => ({
    ...p,
    half: list.length === 8 ? `${groupKey}:${i < 4 ? "top" : "bottom"}` : null,
  }));
};