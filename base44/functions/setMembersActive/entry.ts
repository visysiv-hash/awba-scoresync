import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Switches season membership on or off for one member, or for every member at once.
// Non-members can still log in, but cannot book sessions until they are switched back on.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const active = body.active === true;
    const ids = [];

    if (body.all) {
      const page = await base44.asServiceRole.entities.Member.filter({}, { limit: 500 });
      for (const m of page.items || []) ids.push(m.id);
    } else {
      const id = String(body.member_id || "").trim();
      if (!id) return Response.json({ error: "member_id is required" }, { status: 400 });
      ids.push(id);
    }

    for (let i = 0; i < ids.length; i += 500) {
      await base44.asServiceRole.entities.Member.bulkUpdate(ids.slice(i, i + 500).map((id) => ({ id, active })));
    }

    return Response.json({ success: true, updated: ids.length, active });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}