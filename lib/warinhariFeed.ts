const races = new Set(["White", "Black", "Coloured", "Indian", "Asian", "Other"]);
const statuses = new Set(["active", "inactive", "cancelled"]);
export class WarinHariFeedError extends Error {}

export function normalizeWarinHariStudent(value: unknown) {
  if (!value || typeof value !== "object") throw new WarinHariFeedError("WarinHari returned an invalid student record.");
  const row = value as Record<string, unknown>;
  const string = (key: string) => typeof row[key] === "string" ? row[key].trim() : "";
  const id = string("id");
  const first_name = string("first_name");
  const last_name = string("last_name");
  const updated_at = string("updated_at");
  const status = string("status");
  const dob = string("date_of_birth");
  const missing = [!id && "student ID", !first_name && "first name", !last_name && "surname"].filter(Boolean);
  if (missing.length) throw new WarinHariFeedError(`Missing or invalid: ${missing.join(", ")}.`);
  if (!statuses.has(status)) throw new WarinHariFeedError("WarinHari returned an unsupported membership status.");
  if (!updated_at.endsWith("Z") || !Number.isFinite(Date.parse(updated_at))) {
    throw new WarinHariFeedError("WarinHari returned an invalid update timestamp.");
  }
  if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(dob)) ||
    new Date(dob).toISOString().slice(0, 10) !== dob)) {
    throw new WarinHariFeedError("WarinHari returned an invalid date of birth.");
  }
  const race = string("race");
  if (race && !races.has(race)) throw new WarinHariFeedError("WarinHari returned an unsupported race category.");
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
  let skipped = 0;
  const issues: { id: string | null; row: number; reason: string }[] = [];
  let rowNumber = 0;
  let repeatedIds = 0;
  let cursor = "";
  for (let page = 0; page < 100; page += 1) {
    const url = new URL("https://api.warinhari.online/external/v1/students");
    url.searchParams.set("limit", "500");
    if (cursor) url.searchParams.set("cursor", cursor);
    const response = await request(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    }).catch(() => { throw new WarinHariFeedError("The portal could not connect to WarinHari within the request limit."); });
    if (!response.ok) throw new WarinHariFeedError(`WarinHari returned HTTP ${response.status}.`);
    const payload = await response.json().catch(() => { throw new WarinHariFeedError("WarinHari returned invalid JSON."); });
    if (!Array.isArray(payload?.data) || payload.data.length > 500 ||
        typeof payload.pagination?.has_more !== "boolean") throw new WarinHariFeedError("WarinHari returned an unexpected page format.");
    for (const row of payload.data) {
      rowNumber += 1;
      let student;
      try {
        student = normalizeWarinHariStudent(row);
      } catch (error) {
        if (!(error instanceof WarinHariFeedError)) throw error;
        skipped += 1;
        if (issues.length < 100) issues.push({
          id: typeof row?.id === "string" ? row.id.trim().slice(0, 120) || null : null,
          row: rowNumber,
          reason: error.message,
        });
        continue;
      }
      const previous = students.get(student.id);
      if (previous) repeatedIds += 1;
      if (!previous || Date.parse(previous.updated_at) < Date.parse(student.updated_at)) students.set(student.id, student);
    }
    if (!payload.pagination.has_more) return { students: [...students.values()], skipped, repeatedIds, issues };
    cursor = payload.pagination.next_cursor;
    if (typeof cursor !== "string" || !cursor || cursors.has(cursor)) throw new WarinHariFeedError("Invalid WarinHari pagination cursor.");
    cursors.add(cursor);
  }
  throw new WarinHariFeedError("WarinHari feed exceeded the page limit.");
}
