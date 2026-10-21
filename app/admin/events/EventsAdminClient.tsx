"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import BrandMark from "@/app/components/BrandMark";
import SignOutButton from "@/app/components/SignOutButton";
import { createSupabaseBrowserClient } from "@/lib/supabaseClient";
import type { Event as PortalEvent, EventBooking, Province, School } from "@/lib/types";

type SchoolOption = Pick<School, "id" | "province_id" | "name">;
type SchoolTotal = { event_id: string; school_id: string | null; attendee_count: number; billable_count: number };
const money = (amount: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(amount);

const emptyEvent = {
  title: "",
  event_type: "general",
  province_id: "",
  school_id: "",
  venue: "",
  starts_at: "",
  ends_at: "",
  capacity: "",
  fee_per_attendee: "",
  status: "open",
  description: "",
};

const eventTypes = ["general", "grading", "seminar", "training", "meeting", "tournament"];
const eventStatuses = ["open", "published", "draft", "closed", "cancelled"];

function toDateTimeLocal(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 16);
}

function displayDate(value: string) {
  return new Date(value).toLocaleString("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function EventsAdminClient() {
  const [token, setToken] = useState("");
  const [events, setEvents] = useState<PortalEvent[]>([]);
  const [bookings, setBookings] = useState<EventBooking[]>([]);
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [schools, setSchools] = useState<SchoolOption[]>([]);
  const [schoolTotals, setSchoolTotals] = useState<SchoolTotal[]>([]);
  const [form, setForm] = useState(emptyEvent);
  const [editingId, setEditingId] = useState("");
  const [attendeeFilters, setAttendeeFilters] = useState({ search: "", school_id: "", type: "", event_id: "" });
  const [bookingsPagination, setBookingsPagination] = useState({ page: 1, page_size: 25, total: 0, has_more: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const bookingsByEvent = useMemo(() => {
    return bookings.reduce<Record<string, EventBooking[]>>((grouped, booking) => {
      grouped[booking.event_id] = [...(grouped[booking.event_id] ?? []), booking];
      return grouped;
    }, {});
  }, [bookings]);

  async function loadEvents(activeToken: string, page = 1, appendBookings = false, filters = attendeeFilters) {
    const query = new URLSearchParams();
    query.set("page", String(page));
    query.set("page_size", "25");
    if (filters.search) query.set("attendee_search", filters.search);
    if (filters.school_id) query.set("attendee_school_id", filters.school_id);
    if (filters.type) query.set("attendee_type", filters.type);
    if (filters.event_id) query.set("attendee_event_id", filters.event_id);
    const response = await fetch(`/api/admin/events?${query.toString()}`, {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    const payload = await response.json();

    if (!response.ok) {
      setError(payload.error ?? "Unable to load events.");
      return;
    }

    setEvents(payload.events ?? []);
    setBookings((current) => (appendBookings ? [...current, ...(payload.bookings ?? [])] : payload.bookings ?? []));
    setBookingsPagination(payload.bookings_pagination ?? { page, page_size: 25, total: payload.bookings?.length ?? 0, has_more: false });
    setProvinces(payload.provinces ?? []);
    setSchools(payload.schools ?? []);
    setSchoolTotals(payload.school_totals ?? []);
    setError("");
  }

  useEffect(() => {
    async function loadSession() {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const activeToken = data.session?.access_token;

      if (!activeToken) {
        window.location.href = "/login?next=/admin/events";
        return;
      }

      setToken(activeToken);
      await loadEvents(activeToken);
    }

    loadSession();
    // The initial session load should run once; filters reload through the page controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateField(field: keyof typeof emptyEvent, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateAttendeeFilter(field: keyof typeof attendeeFilters, value: string) {
    setAttendeeFilters((current) => ({ ...current, [field]: value }));
  }

  function resetForm() {
    setEditingId("");
    setForm(emptyEvent);
  }

  function editEvent(eventItem: PortalEvent) {
    setEditingId(eventItem.id);
    setForm({
      title: eventItem.title,
      event_type: eventItem.event_type,
      province_id: eventItem.province_id ?? "",
      school_id: eventItem.school_id ?? "",
      venue: eventItem.venue ?? "",
      starts_at: toDateTimeLocal(eventItem.starts_at),
      ends_at: toDateTimeLocal(eventItem.ends_at),
      capacity: eventItem.capacity?.toString() ?? "",
      fee_per_attendee: eventItem.fee_per_attendee?.toString() ?? "",
      status: eventItem.status,
      description: eventItem.description ?? "",
    });

    window.setTimeout(() => {
      document.getElementById("event-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  }

  async function saveEvent(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setBusy(true);
    setError("");

    const response = await fetch(editingId ? `/api/admin/events/${editingId}` : "/api/admin/events", {
      method: editingId ? "PATCH" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(form),
    });
    const payload = await response.json();
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to save event.");
      return;
    }

    resetForm();
    await loadEvents(token);
  }

  async function deleteEvent(id: string) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/admin/events/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await response.json();
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to delete event.");
      return;
    }

    await loadEvents(token);
  }

  return (
    <main className="app-page">
      <header className="page-header">
        <div>
          <BrandMark compact />
          <p className="eyebrow">Admin</p>
          <h1>Events</h1>
          <p className="muted">Create events, manage details, and see school attendees.</p>
        </div>
        <div className="row-actions">
          <Link className="secondary-button compact" href="/dashboard">Dashboard</Link>
          <SignOutButton />
        </div>
      </header>

      {error ? <section className="content-shell"><p className="form-error">{error}</p></section> : null}

      <section className="two-column-workspace">
        <form className="admin-form" id="event-form" onSubmit={saveEvent}>
          <h2>{editingId ? "Edit event" : "Create event"}</h2>
          <label>
            Event name
            <input value={form.title} onChange={(event) => updateField("title", event.target.value)} required />
          </label>
          <label>
            Event type
            <select value={form.event_type} onChange={(event) => updateField("event_type", event.target.value)}>
              {eventTypes.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </label>
          <label>
            Province
            <select value={form.province_id} onChange={(event) => updateField("province_id", event.target.value)}>
              <option value="">All provinces</option>
              {provinces.map((province) => (
                <option key={province.id} value={province.id}>{province.name}</option>
              ))}
            </select>
          </label>
          <label>
            Specific school
            <select value={form.school_id} onChange={(event) => updateField("school_id", event.target.value)}>
              <option value="">All schools in selected area</option>
              {schools.map((school) => (
                <option key={school.id} value={school.id}>{school.name}</option>
              ))}
            </select>
          </label>
          <label>
            Venue
            <input value={form.venue} onChange={(event) => updateField("venue", event.target.value)} />
          </label>
          <label>
            Start date and time
            <input type="datetime-local" value={form.starts_at} onChange={(event) => updateField("starts_at", event.target.value)} required />
          </label>
          <label>
            End date and time
            <input type="datetime-local" value={form.ends_at} onChange={(event) => updateField("ends_at", event.target.value)} />
          </label>
          <label>
            Capacity
            <input min="0" type="number" value={form.capacity} onChange={(event) => updateField("capacity", event.target.value)} />
          </label>
          <label>
            Fee per attendee (R)
            <input min="0" step="0.01" type="number" placeholder="Not set" value={form.fee_per_attendee} onChange={(event) => updateField("fee_per_attendee", event.target.value)} />
          </label>
          <label>
            Status
            <select value={form.status} onChange={(event) => updateField("status", event.target.value)}>
              {eventStatuses.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
          <label>
            Notes for schools
            <textarea className="order-summary-text" rows={4} value={form.description} onChange={(event) => updateField("description", event.target.value)} />
          </label>
          <div className="button-row">
            <button className="primary-button compact" disabled={busy} type="submit">
              {editingId ? "Save event" : "Create event"}
            </button>
            {editingId ? (
              <button className="secondary-button compact" onClick={resetForm} type="button">Cancel edit</button>
            ) : null}
          </div>
        </form>

        <section className="stat-panel">
          <h2>Event overview</h2>
          <div className="stat-grid">
            <article>
              <strong>{events.length}</strong>
              <span>Total events</span>
            </article>
            <article>
              <strong>{events.filter((eventItem) => ["open", "published"].includes(eventItem.status)).length}</strong>
              <span>Visible to schools</span>
            </article>
            <article>
              <strong>{schoolTotals.reduce((total, school) => total + Number(school.attendee_count), 0)}</strong>
              <span>Attendees added</span>
            </article>
          </div>
          <p className="muted">Only open and published events are visible to school owners.</p>
        </section>
      </section>

      <section className="section-title">
        <h2>Manage events</h2>
        <p>Each card shows the event scope, timing, and attendee count.</p>
      </section>
      <section className="event-card-grid">
        {events.length === 0 ? (
          <article className="empty-state">No events created yet.</article>
        ) : (
          events.map((eventItem) => {
            const eventBookings = bookingsByEvent[eventItem.id] ?? [];
            return (
              <article className="event-card" key={eventItem.id}>
                <div>
                  <p className="eyebrow">{eventItem.event_type}</p>
                  <h2>{eventItem.title}</h2>
                  <p className="muted">{eventItem.description || "No notes added."}</p>
                </div>
                <div className="event-mini-grid">
                  <span className="event-mini-card"><strong>{displayDate(eventItem.starts_at)}</strong><small>Starts</small></span>
                  <span className="event-mini-card"><strong>{eventItem.venue || "No venue"}</strong><small>Venue</small></span>
                  <span className="event-mini-card"><strong>{eventItem.provinces?.name ?? "National"}</strong><small>Province</small></span>
                  <span className="event-mini-card"><strong>{eventItem.schools?.name ?? "All schools"}</strong><small>School</small></span>
                  <span className="event-mini-card"><strong>{eventItem.booking_count ?? eventBookings.length}</strong><small>Attendees</small></span>
                  <span className="event-mini-card"><strong>{eventItem.fee_per_attendee == null ? "Not set" : money(eventItem.fee_per_attendee)}</strong><small>Fee per attendee</small></span>
                  <span className="event-mini-card"><strong>{eventItem.capacity ?? "No limit"}</strong><small>Capacity</small></span>
                </div>
                <div className="row-actions spread-actions">
                  <span className={`status-pill status-${eventItem.status}`}>{eventItem.status}</span>
                  <span className="row-actions">
                    <button className="secondary-button compact" onClick={() => editEvent(eventItem)} type="button">Edit</button>
                    <button className="danger-button compact" disabled={busy} onClick={() => deleteEvent(eventItem.id)} type="button">Delete</button>
                  </span>
                </div>
              </article>
            );
          })
        )}
      </section>

      <section className="section-title">
        <h2>Fees by school</h2>
        <p>Full booking totals per event. Cancelled and rejected attendees are excluded from fees.</p>
      </section>
      <section className="event-school-list">
        {events.map((eventItem) => {
          const totals = schoolTotals.filter((row) => row.event_id === eventItem.id)
            .sort((a, b) => (schools.find((school) => school.id === a.school_id)?.name ?? "No school").localeCompare(schools.find((school) => school.id === b.school_id)?.name ?? "No school"));
          if (!totals.length) return null;
          const billable = totals.reduce((sum, row) => sum + Number(row.billable_count), 0);
          return <section className="content-shell" key={eventItem.id}>
            <div className="event-fee-heading"><div><h3>{eventItem.title}</h3><p className="muted">{displayDate(eventItem.starts_at)}</p></div><strong>{eventItem.fee_per_attendee == null ? "Fee not set" : `${money(billable * eventItem.fee_per_attendee)} total fees`}</strong></div>
            <div className="responsive-table"><table><thead><tr><th>School</th><th>Attendees</th><th>Chargeable attendees</th><th>Fee per attendee</th><th>Total fee payable</th><th></th></tr></thead><tbody>
              {totals.map((row) => <tr key={row.school_id ?? "unassigned"}>
                <td><strong>{schools.find((school) => school.id === row.school_id)?.name ?? "No school"}</strong></td><td>{row.attendee_count}</td><td>{row.billable_count}</td>
                <td>{eventItem.fee_per_attendee == null ? "Not set" : money(eventItem.fee_per_attendee)}</td><td><strong>{eventItem.fee_per_attendee == null ? "Fee not set" : money(Number(row.billable_count) * eventItem.fee_per_attendee)}</strong></td>
                <td><button className="secondary-button compact" type="button" onClick={() => { const filters = { search: "", type: "", school_id: row.school_id ?? "", event_id: eventItem.id }; setAttendeeFilters(filters); void loadEvents(token, 1, false, filters); document.getElementById("event-attendees")?.scrollIntoView({ behavior: "smooth" }); }}>View attendees</button></td>
              </tr>)}
            </tbody></table></div>
          </section>;
        })}
        {schoolTotals.length === 0 ? <p className="empty-state">No school bookings yet.</p> : null}
      </section>

      <section className="section-title" id="event-attendees">
        <h2>Attendees</h2>
        <p>Schools add these from their own event page.</p>
      </section>
      <section className="content-shell table-list">
        <div className="admin-form">
          <h2>Find attendees</h2>
          <label>Event<select value={attendeeFilters.event_id} onChange={(event) => updateAttendeeFilter("event_id", event.target.value)}><option value="">All events</option>{events.map((eventItem) => <option key={eventItem.id} value={eventItem.id}>{eventItem.title}</option>)}</select></label>
          <label>Search<input value={attendeeFilters.search} onChange={(event) => updateAttendeeFilter("search", event.target.value)} placeholder="Name or email" /></label>
          <label>School<select value={attendeeFilters.school_id} onChange={(event) => updateAttendeeFilter("school_id", event.target.value)}><option value="">All schools</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label>
          <label>Type<select value={attendeeFilters.type} onChange={(event) => updateAttendeeFilter("type", event.target.value)}><option value="">All types</option><option value="student">Student</option><option value="instructor">Instructor</option><option value="parent">Parent</option><option value="guest">Guest</option></select></label>
          <div className="row-actions">
            <button className="primary-button compact" onClick={() => loadEvents(token)} type="button">Apply filters</button>
            <button className="secondary-button compact" onClick={() => { const filters = { search: "", school_id: "", type: "", event_id: "" }; setAttendeeFilters(filters); void loadEvents(token, 1, false, filters); }} type="button">Clear</button>
          </div>
          <p className="small-note">Showing {bookings.length} of {bookingsPagination.total} attendees.</p>
        </div>
        {bookings.length === 0 ? (
          <article className="empty-state">No attendees added yet.</article>
        ) : (
          Array.from(new Set(bookings.map((booking) => booking.school_id))).sort((a, b) => (schools.find((school) => school.id === a)?.name ?? "No school").localeCompare(schools.find((school) => school.id === b)?.name ?? "No school")).map((schoolId) => {
            const attendees = bookings.filter((booking) => booking.school_id === schoolId);
            return <details className="event-school-group" key={schoolId ?? "unassigned"} open>
              <summary><strong>{attendees[0]?.schools?.name ?? "No school"}</strong><span>{attendees.length} attendees shown</span></summary>
              <div className="responsive-table"><table><thead><tr><th>Attendee</th><th>Event</th><th>Type</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead><tbody>
                {attendees.map((booking) => <tr key={booking.id}><td><strong>{booking.attendee_name}</strong></td><td>{booking.events?.title ?? "Event"}</td><td>{booking.attendee_type ?? "Attendee"}</td><td>{booking.attendee_email || "-"}</td><td>{booking.attendee_phone || "-"}</td><td><span className={`status-pill status-${booking.status}`}>{booking.status}</span></td></tr>)}
              </tbody></table></div>
            </details>;
          })
        )}
        {bookingsPagination.has_more ? (
          <button className="secondary-button" disabled={busy} onClick={() => loadEvents(token, bookingsPagination.page + 1, true)} type="button">Load more attendees</button>
        ) : null}
      </section>
    </main>
  );
}
