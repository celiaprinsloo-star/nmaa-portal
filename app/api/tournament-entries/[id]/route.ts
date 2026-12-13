import { canAccessSchool, requireApprovedUser } from "@/lib/server/access";
import { logAuditEvent } from "@/lib/server/audit";
import { validateTournamentParticipation } from "@/lib/server/tournamentParticipation";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { normalizeOptionalTournamentResult, normalizeTournamentCategory, tournamentPointsForResult } from "@/lib/tournamentRules";

type EntryRouteContext = {
  params: Promise<{ id: string }>;
};

function cleanEntryBody(body: Record<string, unknown> | null) {
  const medal = normalizeOptionalTournamentResult(String(body?.medal ?? body?.result ?? ""));
  const resultLabel = String(body?.result_label ?? "").trim() || null;
  const status = medal || resultLabel ? "entered" : "registered";

  return {
    tournament_id: String(body?.tournament_id ?? "").trim(),
    student_id: String(body?.student_id ?? "").trim(),
    school_id: String(body?.school_id ?? "").trim(),
    category: normalizeTournamentCategory(String(body?.category ?? "")) || null,
    result_label: resultLabel,
    medal,
    points: medal ? tournamentPointsForResult(medal) : null,
    special_needs: Boolean(body?.special_needs),
    status,
  };
}

export async function PATCH(request: Request, context: EntryRouteContext) {
  const { user, response } = await requireApprovedUser(request);

  if (!user) return response;

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase.from("tournament_entries")
    .select("school_id,status,student_id,tournament_id,category").eq("id", id).single();

  if (body?.clear_result === true) {
    if (!existing || !(await canAccessSchool(supabase, user, existing.school_id))) {
      return Response.json({ error: "Tournament event not found." }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("tournament_entries")
      .update({ result_label: null, medal: null, points: null, status: "registered" })
      .eq("id", id)
      .select("id,tournament_id,student_id,school_id,category,result_label,medal,points,special_needs,status,students(first_name,last_name,belt_rank,date_of_birth,gender),schools(name),tournaments(name)")
      .single();

    if (error) return Response.json({ error: error.message }, { status: 400 });

    await logAuditEvent({
      actorId: user.id,
      action: "tournament_entry.result_cleared",
      entityTable: "tournament_entries",
      entityId: id,
      summary: "Cleared tournament result",
      metadata: { school_id: data.school_id },
    });

    return Response.json({ entry: data });
  }

  const entry = cleanEntryBody(body);

  if (entry.status === "registered" && user.profile.role === "instructor") {
    return Response.json({ error: "Only school owners can manage tournament registrations." }, { status: 403 });
  }

  if (!existing || !(await canAccessSchool(supabase, user, existing.school_id)) || !(await canAccessSchool(supabase, user, entry.school_id))) {
    return Response.json({ error: "Tournament event not found." }, { status: 404 });
  }

  const sameRegistration = existing.school_id === entry.school_id && existing.student_id === entry.student_id &&
    existing.tournament_id === entry.tournament_id && existing.category === entry.category;
  if (user.profile.role === "instructor" && !sameRegistration) {
    return Response.json({ error: "Instructors can edit results without changing the registration details." }, { status: 403 });
  }
  const validationError = await validateTournamentParticipation(
    supabase, entry, entry.status === "registered" || !sameRegistration, sameRegistration && entry.status !== "registered",
  );
  if (validationError) return Response.json({ error: validationError }, { status: 400 });

  const { data: duplicateEntry } = await supabase
    .from("tournament_entries")
    .select("id")
    .eq("tournament_id", entry.tournament_id)
    .eq("student_id", entry.student_id)
    .eq("category", entry.category)
    .neq("id", id)
    .maybeSingle();

  if (duplicateEntry) {
    return Response.json({ error: "This student is already registered for that tournament category." }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("tournament_entries")
    .update(entry)
    .eq("id", id)
    .select("id,tournament_id,student_id,school_id,category,result_label,medal,points,special_needs,status,students(first_name,last_name,belt_rank,date_of_birth,gender),schools(name),tournaments(name)")
    .single();

  if (error) return Response.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    actorId: user.id,
    action: "tournament_entry.updated",
    entityTable: "tournament_entries",
    entityId: id,
    summary: data.medal ? "Updated tournament result" : "Updated tournament registration",
    metadata: { school_id: data.school_id, medal: data.medal, points: data.points },
  });

  return Response.json({ entry: data });
}

export async function DELETE(request: Request, context: EntryRouteContext) {
  const { user, response } = await requireApprovedUser(request);

  if (!user) return response;

  const { id } = await context.params;
  const supabase = createSupabaseAdminClient();
  const { data: existing } = await supabase.from("tournament_entries").select("school_id,status").eq("id", id).single();

  if (!existing || !(await canAccessSchool(supabase, user, existing.school_id))) {
    return Response.json({ error: "Tournament event not found." }, { status: 404 });
  }

  if (existing.status === "registered" && user.profile.role === "instructor") {
    return Response.json({ error: "Only school owners can delete tournament registrations." }, { status: 403 });
  }

  const { error } = await supabase.from("tournament_entries").delete().eq("id", id);

  if (error) return Response.json({ error: error.message }, { status: 400 });

  await logAuditEvent({
    actorId: user.id,
    action: "tournament_entry.deleted",
    entityTable: "tournament_entries",
    entityId: id,
    summary: "Deleted tournament result",
  });

  return Response.json({ ok: true });
}
