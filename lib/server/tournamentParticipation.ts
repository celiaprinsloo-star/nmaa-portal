import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { tournamentCategories } from "@/lib/tournamentRules";

export async function validateTournamentParticipation(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  entry: { student_id: string; school_id: string; tournament_id: string; category: string | null },
  registration: boolean,
  historicalCategory = false,
) {
  const [student, tournament, school] = await Promise.all([
    supabase.from("students").select("membership_status").eq("id", entry.student_id).eq("school_id", entry.school_id).maybeSingle(),
    supabase.from("tournaments").select("province_id,registration_closes_at,tournament_categories").eq("id", entry.tournament_id).maybeSingle(),
    supabase.from("schools").select("province_id").eq("id", entry.school_id).maybeSingle(),
  ]);
  if (student.error || tournament.error || school.error) return "Unable to verify tournament participation.";
  if (!student.data) return "Select a student from this school.";
  if (!tournament.data || !school.data || (tournament.data.province_id && tournament.data.province_id !== school.data.province_id)) {
    return "This tournament is unavailable to this school.";
  }
  const categories: readonly string[] = tournament.data.tournament_categories?.length
    ? tournament.data.tournament_categories : tournamentCategories;
  if (!entry.category || (!historicalCategory && !categories.includes(entry.category))) {
    return "Select a category offered by this tournament.";
  }
  if (registration) {
    if (student.data.membership_status !== "active") return "Only active students can register.";
    const deadline = tournament.data.registration_closes_at;
    if (deadline && Date.now() >= Date.parse(deadline)) return "Registration for this tournament has closed.";
  }
  return null;
}
