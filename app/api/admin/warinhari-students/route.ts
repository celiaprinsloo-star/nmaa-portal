import { requireAdmin } from "@/lib/server/requireAdmin";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { readWarinHariFeed } from "@/lib/warinhariFeed";
import { createHash } from "node:crypto";

export async function POST(request: Request) {
  const { user, response } = await requireAdmin(request);
  if (!user) return response;
  const token = process.env.WARINHARI_API_TOKEN;
  if (!token) return Response.json({ error: "WarinHari API token is not configured." }, { status: 503 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body.apply !== "boolean" || (body.apply && (
    !Array.isArray(body.new_ids) || body.new_ids.some((id: unknown) => typeof id !== "string")
  ))) return Response.json({ error: "Invalid sync request." }, { status: 400 });
  try {
    const students = await readWarinHariFeed(token);
    const revision = createHash("sha256").update(JSON.stringify(students)).digest("hex");
    if (body.apply && body.revision !== revision) {
      return Response.json({ error: "The WarinHari feed changed. Preview it again before applying." }, { status: 409 });
    }
    const { data, error } = await createSupabaseAdminClient().rpc("sync_warinhari_students", {
      p_students: students,
      p_apply: body.apply,
      p_new_ids: body.apply ? body.new_ids : [],
    });
    if (error) {
      return Response.json({ error: error.message === "WarinHari school has not been configured."
        ? error.message : "The database could not process the sync." }, { status: 409 });
    }
    return Response.json({ rows: data, revision }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error && /^WarinHari returned HTTP \d+\./.test(error.message)
      ? error.message : "Could not verify the WarinHari feed. No students were updated.";
    return Response.json({ error: message }, { status: 502 });
  }
}
