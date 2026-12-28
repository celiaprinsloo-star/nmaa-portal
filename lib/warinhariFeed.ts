const races = new Set(["White", "Black", "Coloured", "Indian", "Asian", "Other"]);
const statuses = new Set(["active", "inactive", "cancelled"]);

export function normalizeWarinHariStudent(value: unknown) {
  if (!value || typeof value !== "object") throw new Error("Invalid student feed record.");
  const row = value as Record<string, unknown>;
  const string = (key: string) => typeof row[key] === "string" ? row[key].trim() : "";
  const id = string("id");
  const first_name = string("first_name");
  const last_name = string("last_name");
  const updated_at = string("updated_at");
  const status = string("status");
  const dob = string("date_of_birth");
  if (!id || !first_name || !last_name || !statuses.has(status) ||
      !updated_at.endsWith("Z") || !Number.isFinite(Date.parse(updated_at)) ||
      (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(dob)) ||
        new Date(dob).toISOString().slice(0, 10) !== dob))) {
    throw new Error("Invalid student feed record.");
  }
  const race = string("race");
  if (race && !races.has(race)) throw new Error("Unexpected race category in student feed.");
  const rank = string("belt_rank");
  const degree = /^BLACK_([1-9])DBB$/.exec(rank);
  const ordinal = degree ? ["", "1st", "2nd", "3rd"][Number(degree[1])] ?? degree[1] + "th" : "";
  return {
    id, first_name, last_name, updated_at, date_of_birth: dob || null,
    gender: string("gender").toLowerCase() || null, race: race || null,
    belt_rank: degree ? `Black ${ordinal} Deg` : rank ? rank[0].toUpperCase() + rank.slice(1).toLowerCase() : null,
    status: row.deleted_at ? "cancelled" : status,
  };
}

export async function readWarinHariFeed(token: string, request = fetch) {
  const students = new Map<string, ReturnType<typeof normalizeWarinHariStudent>>();
  const cursors = new Set<string>();
  let cursor = "";
  for (let page = 0; page < 100; page += 1) {
    const url = new URL("https://api.warinhari.online/external/v1/students");
    url.searchParams.set("limit", "500");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await request(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`WarinHari returned HTTP ${response.status}. No students were updated.`);
    const payload = await response.json();
    if (!Array.isArray(payload?.data) || payload.data.length > 500 ||
        typeof payload.pagination?.has_more !== "boolean") throw new Error("Invalid WarinHari page.");
    for (const row of payload.data) {
      const student = normalizeWarinHariStudent(row);
      const previous = students.get(student.id);
      if (!previous || Date.parse(previous.updated_at) < Date.parse(student.updated_at)) students.set(student.id, student);
    }
    if (!payload.pagination.has_more) return [...students.values()];
    cursor = payload.pagination.next_cursor;
    if (typeof cursor !== "string" || !cursor || cursors.has(cursor)) throw new Error("Invalid WarinHari pagination cursor.");
    cursors.add(cursor);
  }
  throw new Error("WarinHari feed exceeded the page limit.");
}
