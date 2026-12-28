import { requireAdmin } from "@/lib/server/requireAdmin";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { readWarinHariFeed, WarinHariFeedError } from "@/lib/warinhariFeed";
import { createHash } from "node:crypto";
import { readAllPages } from "@/lib/server/readAllPages";

function normalizedName(first: string, last: string) {
  return `${first.trim().replace(/\s+/g, " ")} ${last.trim().replace(/\s+/g, " ")}`.toLowerCase();
}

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
    const { students, skipped, repeatedIds, issues } = await readWarinHariFeed(token);
    if (body.apply && skipped > 0) {
      return Response.json({ error: "Correct the skipped WarinHari records before importing." }, { status: 409 });
    }
    const revision = createHash("sha256").update(JSON.stringify(students)).digest("hex");
    if (body.apply && body.revision !== revision) {
      return Response.json({ error: "The WarinHari feed changed. Preview it again before applying." }, { status: 409 });
    }
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("sync_warinhari_students", {
      p_students: students,
      p_apply: body.apply,
      p_new_ids: body.apply ? body.new_ids : [],
    });
    if (error) {
      return Response.json({ error: error.message === "WarinHari school has not been configured."
        ? error.message : "The database could not process the sync." }, { status: 409 });
    }
    if (body.apply) return Response.json({ rows: data, revision, skipped, repeatedIds, issues }, { headers: { "Cache-Control": "no-store" } });

    const { data: binding, error: bindingError } = await supabase.from("warinhari_student_sync_config")
      .select("school_id").eq("singleton", true).single();
    if (bindingError || !binding) throw new Error("School binding unavailable.");
    const roster = await readAllPages((from, to) => supabase.from("students")
      .select("id,first_name,last_name,date_of_birth", { count: "exact" })
      .eq("school_id", binding.school_id).order("id").range(from, to));
    if (roster.error) throw new Error("School roster unavailable.");
    const incoming = new Map(students.map((student) => [student.id, student]));
    const names = new Map<string, number>();
    for (const student of students) {
      const key = normalizedName(student.first_name, student.last_name);
      names.set(key, (names.get(key) ?? 0) + 1);
    }
    const rows = (data as { id: string; name: string; action: string }[]).map((row) => {
      const student = incoming.get(row.id);
      if (!student) throw new Error("Unexpected preview row.");
      const key = normalizedName(student.first_name, student.last_name);
      const candidates = row.action === "review_match"
        ? roster.data.filter((candidate) => normalizedName(candidate.first_name, candidate.last_name) === key)
        : [];
      return {
        ...row,
        sameNameInFeed: names.get(key) ?? 1,
        candidates: candidates.map((candidate) => ({
          id: candidate.id,
          birthDate: !student.date_of_birth || !candidate.date_of_birth ? "missing"
            : student.date_of_birth === candidate.date_of_birth ? "matches" : "differs",
        })),
      };
    });
    return Response.json({ rows, revision, skipped, repeatedIds, issues }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof WarinHariFeedError ? error.message : "Could not verify the WarinHari feed.";
    return Response.json({ error: `${message} No students were updated.` }, { status: 502 });
  }
}
