import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readWarinHariFeed } from "../../lib/warinhariFeed.ts";

const { PGlite } = await import(process.argv[2]);
const db = new PGlite();
const schoolA = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const schoolB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const fictional = {
  id: "fixture-1", first_name: "Fictional", last_name: "Example",
  date_of_birth: "2011-04-18", race: "Asian", gender: "Female",
  belt_rank: "BLACK_1DBB", updated_at: "2026-12-01T00:00:00Z", status: "active",
  school_id: schoolB,
};

try {
  const calls = [];
  const { students: feed, skipped, repeatedIds } = await readWarinHariFeed("fictional-key", async (url) => {
    calls.push(url.searchParams.get("cursor"));
    return Response.json({
      data: calls.length === 1 ? [fictional, { ...fictional, first_name: "" }] : [fictional],
      pagination: { has_more: calls.length === 1, next_cursor: "second" },
    });
  });
  assert.deepEqual(calls, [null, "second"]);
  assert.equal(feed.length, 1);
  assert.equal(skipped, 1);
  assert.equal(repeatedIds, 1);
  assert.equal(feed[0].belt_rank, "Black 1st Deg");
  assert.equal(feed[0].race, "Asian");
  assert(!Object.hasOwn(feed[0], "school_id"));
  await assert.rejects(() => readWarinHariFeed("fictional-key", async () =>
    Response.json({ data: [fictional], pagination: { has_more: true, next_cursor: "loop" } })), /cursor/);

  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.schools (id uuid primary key);
    create table public.students (
      id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id),
      first_name text not null, last_name text not null, date_of_birth date, gender text, race text,
      belt_rank text, membership_status text, external_source text, external_student_id text,
      updated_at timestamptz default now(), unique (external_source, external_student_id)
    );
    insert into public.schools values ('${schoolA}'), ('${schoolB}');
  `);
  await db.exec(await readFile(new URL("../migrations/040_warinhari_student_sync.sql", import.meta.url), "utf8"));
  async function sync(student, apply = false, ids = []) {
    const { rows } = await db.query("select public.sync_warinhari_students($1::jsonb,$2,$3::text[]) as result",
      [JSON.stringify([student]), apply, ids]);
    return rows[0].result[0].action;
  }
  await assert.rejects(() => sync(feed[0]), /not been configured/);
  await db.query("insert into public.warinhari_student_sync_config(school_id) values ($1)", [schoolA]);
  await db.exec("set role authenticated");
  await assert.rejects(() => sync(feed[0]), /permission denied/);
  await db.exec("reset role");

  assert.equal(await sync(feed[0]), "new");
  assert.equal((await db.query("select id from students")).rows.length, 0);
  assert.equal(await sync(feed[0], true), "new");
  assert.equal(await sync({ ...feed[0], school_id: schoolB }, true, [fictional.id]), "inserted");
  const original = (await db.query("select id, school_id from students")).rows[0];
  assert.equal(original.school_id, schoolA);
  assert.equal(await sync(feed[0], true, [fictional.id]), "unchanged");
  assert.equal(await sync({ ...feed[0], id: "different-id" }, true, ["different-id"]), "review_match");
  assert.equal(await sync({ ...feed[0], status: "cancelled", updated_at: "2026-12-02T00:00:00Z" }, true), "update");
  assert.equal(await sync(feed[0], true), "unchanged");
  assert.deepEqual((await db.query("select id, school_id, membership_status from students")).rows,
    [{ ...original, membership_status: "cancelled" }]);

  await db.query("insert into students(school_id,first_name,last_name,external_source,external_student_id) values ($1,'Other','School','warinhari','wrong-school')", [schoolB]);
  assert.equal(await sync({ ...feed[0], id: "wrong-school" }, true), "school_conflict");
  assert.deepEqual((await db.query("select school_id, first_name from students where external_student_id='wrong-school'")).rows,
    [{ school_id: schoolB, first_name: "Other" }]);
  await db.query("insert into students(school_id,first_name,last_name) values ($1,'Existing','NMAA Student')", [schoolA]);
  assert.equal(await sync({ ...feed[0], id: "unlinked", first_name: "existing", last_name: "NMAA  STUDENT" },
    true, ["unlinked"]), "review_match");
  assert.equal((await db.query("select count(*)::int as count from students where school_id=$1", [schoolA])).rows[0].count, 2);
  console.log("PASS: fictional feed pagination, approved additions, stable IDs, no duplicate, cancellation, stale update, and school isolation.");
} finally {
  await db.close();
}
