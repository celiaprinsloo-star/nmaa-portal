import { requireApprovedUser } from "@/lib/server/access";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireApprovedUser(request);
  if (!user) return response;
  const isSuperAdmin = user.profile.role === "super_admin";
  if (!isSuperAdmin && (user.profile.role !== "school_owner" || !user.profile.school_id)) {
    return Response.json({ error: "Only super admins and linked school owners can print student cards." }, { status: 403 });
  }

  const { id } = await params;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return Response.json({ error: "Student card not found." }, { status: 404 });
  }
  const supabase = createSupabaseAdminClient();
  const query = supabase.from("students")
    .select("first_name,last_name,membership_number,schools(name)")
    .eq("id", id)
    .eq("membership_status", "active");
  if (!isSuperAdmin) query.eq("school_id", user.profile.school_id);
  const { data, error } = await query.maybeSingle();
  if (error) return Response.json({ error: "Unable to load the student card." }, { status: 500 });
  if (!data) return Response.json({ error: "Student card not found." }, { status: 404 });

  const school = Array.isArray(data.schools) ? data.schools[0] : data.schools;
  const number = String(data.membership_number).padStart(6, "0");
  return Response.json({
    name: `${data.first_name} ${data.last_name}`.trim(),
    school: school?.name ?? "",
    membershipNumber: `NMAA-${number}`,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
