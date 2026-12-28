import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const { PGlite } = await import(process.argv[2]);
const db = new PGlite();
try {
  await db.exec(`
    create role service_role;
    create table public.students(id int primary key, name text);
    insert into students values (1, 'Fictional Student');
  `);
  const migration = await readFile(new URL("../migrations/041_student_membership_numbers.sql", import.meta.url), "utf8");
  await db.exec(migration);
  await db.exec(`
    insert into students(id, name) values (2, 'Another Fictional Student');
    update students set name = 'Fictional Student Renamed' where id = 1;
  `);
  await assert.rejects(db.exec("update students set membership_number=999 where id=1"), /cannot be changed/);
  await db.exec(migration);
  const { rows } = await db.query("select membership_number::int as n from students order by id");
  assert.deepEqual(rows, [{ n: 1 }, { n: 2 }]);
  console.log("PASS: existing and new fictional students have unique permanent numbers.");
} finally {
  await db.close();
}
