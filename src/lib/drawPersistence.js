import { base44 } from "@/api/base44Client";

export async function loadDrawNight(date) {
  const page = await base44.entities.DrawNight.filter(
    { date, archived: { $ne: true } },
    { sort: "-updated_date", limit: 1 }
  );
  return page.items?.[0] || null;
}

export function drawEdits(record) {
  return {
    groups: record.groups || [],
    matches: record.matches || [],
    variant: record.variant,
    pairing_scope: record.pairing_scope,
    last_groups_format: record.last_groups_format || "doubles",
    singles_nets: record.singles_nets || [],
    american_doubles: record.american_doubles || [],
  };
}

const canonical = (value) => JSON.stringify(value, (_, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item
);

// A single-id conditional update checks the version atomically at write time.
// An old tab must never replace a more recently saved or restored draw.
export async function updateDrawNight(record, changes) {
  const result = await base44.entities.DrawNight.updateMany(
    { id: record.id, updated_date: record.updated_date },
    { $set: changes }
  );
  if (result.updated !== 1) {
    const error = new Error("This draw has changed since it was opened. Load the saved draw before saving or publishing. Nothing was overwritten.");
    error.code = "DRAW_CHANGED";
    throw error;
  }
  const saved = await base44.entities.DrawNight.get(record.id);
  if (Object.entries(changes).some(([key, value]) => canonical(saved[key]) !== canonical(value))) {
    throw new Error("The saved draw changed again. Load the saved draw before printing or publishing.");
  }
  return saved;
}