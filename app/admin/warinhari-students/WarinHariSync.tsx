"use client";

import Link from "next/link";
import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabaseClient";

type Row = { id: string; name: string; action: string; sameNameInFeed?: number;
  candidates?: { id: string; birthDate: "matches" | "differs" | "missing" }[] };
type Issue = { id: string | null; row: number; reason: string };
const labels: Record<string, string> = {
  new: "New student", inserted: "Added", update: "Linked record update",
  unchanged: "Unchanged", review_match: "Possible existing student",
  school_conflict: "School conflict", skip_inactive: "Inactive or cancelled, no linked record",
};

export default function WarinHariSync() {
  const [rows, setRows] = useState<Row[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [previewReady, setPreviewReady] = useState(false);
  const [revision, setRevision] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function sync(apply: boolean) {
    setBusy(true);
    setError("");
    setMessage("");
    setPreviewReady(false);
    setRows([]);
    setIssues([]);
    try {
      const { data } = await createSupabaseBrowserClient().auth.getSession();
      if (!data.session) throw new Error("Sign in again to continue.");
      const response = await fetch("/api/admin/warinhari-students", {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ apply, new_ids: selected, revision }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Sync could not complete.");
      setRows(payload.rows);
      setIssues(payload.issues ?? []);
      setRevision(payload.revision);
      setSelected([]);
      setPreviewReady(!apply && payload.skipped === 0);
      setMessage(apply ? "Sync complete." :
        `Previewed ${payload.rows.length} students. Skipped invalid records: ${payload.skipped}. Repeated ID rows: ${payload.repeatedIds}.` +
        (payload.skipped ? " Import is blocked until the skipped records are corrected." : ""));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Sync could not complete.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="app-page">
    <header className="page-header">
      <h1>WarinHari student sync</h1>
      <Link className="secondary-button compact" href="/dashboard">Dashboard</Link>
    </header>
    <section className="content-shell table-list">
      <div className="row-actions">
        <button className="secondary-button compact" disabled={busy} onClick={() => sync(false)} type="button">Preview feed</button>
        <button className="primary-button compact" disabled={busy || !previewReady ||
          (!selected.length && !rows.some((row) => row.action === "update"))} onClick={() => sync(true)} type="button">
          Apply updates and add {selected.length} selected
        </button>
      </div>
      <p role="status">{busy ? "Reading WarinHari feed..." : message}</p>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {issues.length ? <section aria-label="Skipped records">
        <h2>Skipped records</h2>
        <ul>{issues.map((issue) => <li key={issue.row}>
          Feed row {issue.row}{issue.id ? ` (WarinHari ID: ${issue.id})` : ""}: {issue.reason}
        </li>)}</ul>
      </section> : null}
      {rows.length ? <div className="responsive-table"><table>
        <thead><tr><th>Student</th><th>Status</th><th>Match review</th><th>Add</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <td>{row.name}<br /><small>WarinHari ID: {row.id}</small></td>
          <td>{labels[row.action] ?? row.action}</td>
          <td>
            {(row.sameNameInFeed ?? 0) > 1 ? <p>{row.sameNameInFeed} feed records share this name.</p> : null}
            {row.candidates?.map((candidate) => <div key={candidate.id} data-birth-comparison={candidate.birthDate}>
              <small>NMAA ID: {candidate.id}</small><br />
              {candidate.birthDate === "missing" ? "Date of birth unavailable" : `Date of birth ${candidate.birthDate}`}
            </div>)}
          </td><td>
            {row.action === "new" && previewReady ? <input type="checkbox" aria-label={`Add ${row.name}`}
              checked={selected.includes(row.id)} onChange={(event) => {
                const checked = event.target.checked;
                setSelected((current) => checked ? [...current, row.id] : current.filter((id) => id !== row.id));
              }} /> : null}
          </td>
        </tr>)}</tbody>
      </table></div> : null}
    </section>
  </main>;
}
