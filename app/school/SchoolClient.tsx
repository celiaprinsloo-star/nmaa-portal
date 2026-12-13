"use client";

/* eslint-disable @next/next/no-img-element */

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import BrandMark from "@/app/components/BrandMark";
import SignOutButton from "@/app/components/SignOutButton";
import SchoolNavigation from "@/app/components/SchoolNavigation";
import { createSupabaseBrowserClient } from "@/lib/supabaseClient";
import { tournamentCategories, tournamentPointsForResult, tournamentResults } from "@/lib/tournamentRules";
import type {
  ComplianceDocument,
  ComplianceRequirement,
  Instructor,
  School,
  Student,
  Tournament,
  TournamentEntry,
  TournamentSchoolFeePayment,
} from "@/lib/types";

type BasicInstructor = Pick<Instructor, "id" | "school_id" | "full_name">;
type StudentOption = Pick<Student, "id" | "school_id" | "first_name" | "last_name" | "belt_rank"> & {
  schools?: { name: string } | null;
};

type SchoolSection = "overview" | "details" | "instructors" | "compliance" | "results" | "tournaments";

type SchoolClientProps = {
  section?: SchoolSection;
};

type CategoryResultDraft = {
  medal: string;
  result_label: string;
};

type SchoolTournamentSortKey = "student" | "category" | "result" | "points" | "age" | "rank";

type SchoolTournamentControls = {
  sort: SchoolTournamentSortKey;
  category: string;
  result: string;
  missingResults: boolean;
};

const defaultTournamentControls: SchoolTournamentControls = {
  sort: "student",
  category: "",
  result: "",
  missingResults: false,
};

const medalDisplayOrder = ["Gold", "Silver", "Bronze", "Participation", "Pending result"];

const instructorRanks = [
  "Green Belt",
  "Purple Belt",
  "Blue Belt",
  "Brown Belt",
  "Red Belt",
  "Rec Black Belt",
  "1st Degree",
  "2nd Degree",
  "3rd Degree",
  "4th Degree",
  "5th Degree",
  "6th Degree",
];

const collarLevels = ["RWR", "BWB", "Red Collar", "Blue Collar", "Black Collar"];

const emptySchool = {
  name: "",
  registration_number: "",
  city: "",
  address: "",
  contact_email: "",
  contact_phone: "",
  logo_url: "",
};

const emptyInstructor = {
  school_id: "",
  full_name: "",
  email: "",
  phone: "",
  certification_level: "",
  rank: "",
  collar_level: "",
  certification_date: "",
  training_status: "pending",
  training_expires_at: "",
  active: true,
};

const emptyDocument = {
  school_id: "",
  instructor_id: "",
  requirement_id: "",
  document_name: "",
  storage_path: "",
  status: "submitted",
  expires_at: "",
};

const emptyResult = {
  tournament_id: "",
  student_id: "",
  school_id: "",
  category: "",
  medal: "participation",
  result_label: "",
  special_needs: false,
  status: "entered",
};

const emptyRegistration = {
  tournament_id: "",
  student_id: "",
  school_id: "",
  category: "",
  medal: "",
  result_label: "",
  special_needs: false,
  status: "registered",
};

function studentAge(dateOfBirth: string | null) {
  if (!dateOfBirth) return null;

  const birthDate = new Date(dateOfBirth);
  if (Number.isNaN(birthDate.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const hasBirthdayPassed =
    today.getMonth() > birthDate.getMonth() ||
    (today.getMonth() === birthDate.getMonth() && today.getDate() >= birthDate.getDate());

  if (!hasBirthdayPassed) age -= 1;
  return age;
}

function tournamentAgeReferenceDate(tournament: Tournament | null) {
  const startDate = tournament?.starts_at ? new Date(tournament.starts_at) : new Date();
  const fallbackDate = Number.isNaN(startDate.getTime()) ? new Date() : startDate;

  if (tournament?.age_calculation_basis === "year_end") {
    return new Date(fallbackDate.getFullYear(), 11, 31);
  }

  return fallbackDate;
}

function studentAgeForTournament(dateOfBirth: string | null | undefined, tournament: Tournament | null) {
  if (!dateOfBirth) return "Not recorded";

  const birthDate = new Date(dateOfBirth);
  if (Number.isNaN(birthDate.getTime())) return "Not recorded";

  const referenceDate = tournamentAgeReferenceDate(tournament);
  let age = referenceDate.getFullYear() - birthDate.getFullYear();
  const hasBirthdayPassed =
    referenceDate.getMonth() > birthDate.getMonth() ||
    (referenceDate.getMonth() === birthDate.getMonth() && referenceDate.getDate() >= birthDate.getDate());

  if (!hasBirthdayPassed) age -= 1;
  return String(age);
}

function ageBasisLabel(value: string | null | undefined) {
  return value === "year_end" ? "Age on 31 Dec of tournament year" : "Age on competition date";
}

export default function SchoolClient({ section = "overview" }: SchoolClientProps) {
  const [token, setToken] = useState("");
  const [school, setSchool] = useState<School | null>(null);
  const [workspaceRole, setWorkspaceRole] = useState("");
  const [schoolForm, setSchoolForm] = useState(emptySchool);
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [instructorForm, setInstructorForm] = useState(emptyInstructor);
  const [editingInstructorId, setEditingInstructorId] = useState("");
  const [documents, setDocuments] = useState<ComplianceDocument[]>([]);
  const [requirements, setRequirements] = useState<ComplianceRequirement[]>([]);
  const [documentInstructors, setDocumentInstructors] = useState<BasicInstructor[]>([]);
  const [documentForm, setDocumentForm] = useState(emptyDocument);
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [editingDocumentId, setEditingDocumentId] = useState("");
  const [schoolStudents, setSchoolStudents] = useState<Student[]>([]);
  const [entries, setEntries] = useState<TournamentEntry[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [feePayments, setFeePayments] = useState<TournamentSchoolFeePayment[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [resultForm, setResultForm] = useState(emptyResult);
  const [resultCategories, setResultCategories] = useState<string[]>([]);
  const [resultCategoryDrafts, setResultCategoryDrafts] = useState<Record<string, CategoryResultDraft>>({});
  const [editingResultId, setEditingResultId] = useState("");
  const [registrationForm, setRegistrationForm] = useState(emptyRegistration);
  const [registrationCategories, setRegistrationCategories] = useState<string[]>([]);
  const [editingRegistrationId, setEditingRegistrationId] = useState("");
  const [tournamentControls, setTournamentControls] = useState<Record<string, SchoolTournamentControls>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [todayTimestamp] = useState(() => Date.now());
  const registrationFormRef = useRef<HTMLFormElement | null>(null);

  const loadAll = useCallback(async (activeToken: string) => {
    const headers = { Authorization: `Bearer ${activeToken}` };
    const needsInstructors = ["overview", "instructors", "compliance"].includes(section);
    const needsDocuments = ["overview", "compliance"].includes(section);
    const needsResults = ["overview", "results", "tournaments"].includes(section);
    const needsStudents = ["overview", "details"].includes(section);

    const schoolRes = await fetch("/api/school", { headers });
    const schoolPayload = await schoolRes.json();

    if (!schoolRes.ok) {
      setError(schoolPayload.error ?? "Unable to load school.");
      return;
    }

    const [instructorsPayload, documentsPayload, resultsPayload, studentsPayload] = await Promise.all([
      needsInstructors
        ? fetch("/api/instructors", { headers }).then(async (response) => ({
            ok: response.ok,
            payload: await response.json(),
          }))
        : Promise.resolve({ ok: true, payload: { instructors: [] } }),
      needsDocuments
        ? fetch("/api/compliance-documents", { headers }).then(async (response) => ({
            ok: response.ok,
            payload: await response.json(),
          }))
        : Promise.resolve({ ok: true, payload: { documents: [], requirements: [], instructors: [] } }),
      needsResults
        ? fetch("/api/tournament-entries", { headers }).then(async (response) => ({
            ok: response.ok,
            payload: await response.json(),
          }))
        : Promise.resolve({ ok: true, payload: { entries: [], tournaments: [], students: [] } }),
      needsStudents
        ? (async () => {
            const students: Student[] = [];
            for (let page = 1; ; page += 1) {
              const response = await fetch(`/api/students?page_size=100&page=${page}`, { headers });
              const payload = await response.json();
              if (!response.ok) return { ok: false, payload };
              students.push(...payload.students);
              if (!payload.pagination?.has_more) return { ok: true, payload: { students } };
            }
          })()
        : Promise.resolve({ ok: true, payload: { students: [] } }),
    ]);

    if (!instructorsPayload.ok || !documentsPayload.ok || !resultsPayload.ok || !studentsPayload.ok) {
      setError(
        instructorsPayload.payload.error ??
          documentsPayload.payload.error ??
          resultsPayload.payload.error ??
          studentsPayload.payload.error ??
          "Unable to load school workspace.",
      );
      return;
    }

    const activeSchool = schoolPayload.school as School;
    setSchool(activeSchool);
    setWorkspaceRole(schoolPayload.role);
    setSchoolForm({
      name: activeSchool.name,
      registration_number: activeSchool.registration_number ?? "",
      city: activeSchool.city ?? "",
      address: activeSchool.address ?? "",
      contact_email: activeSchool.contact_email ?? "",
      contact_phone: activeSchool.contact_phone ?? "",
      logo_url: activeSchool.logo_url ?? "",
    });
    setInstructors(instructorsPayload.payload.instructors);
    setDocuments(documentsPayload.payload.documents);
    setRequirements(documentsPayload.payload.requirements);
    setDocumentInstructors(documentsPayload.payload.instructors);
    setEntries(resultsPayload.payload.entries);
    setTournaments(resultsPayload.payload.tournaments);
    setFeePayments(resultsPayload.payload.feePayments ?? []);
    setStudents(resultsPayload.payload.students);
    setSchoolStudents(studentsPayload.payload.students);
    setInstructorForm((current) => ({ ...current, school_id: activeSchool.id }));
    setDocumentForm((current) => ({
      ...current,
      school_id: activeSchool.id,
      requirement_id: current.requirement_id || documentsPayload.payload.requirements[0]?.id || "",
    }));
    setResultForm((current) => ({
      ...current,
      tournament_id: current.tournament_id || resultsPayload.payload.tournaments[0]?.id || "",
      student_id: current.student_id || resultsPayload.payload.students[0]?.id || "",
      school_id: current.school_id || resultsPayload.payload.students[0]?.school_id || activeSchool.id,
    }));
    setRegistrationForm((current) => ({
      ...current,
      tournament_id: current.tournament_id || resultsPayload.payload.tournaments[0]?.id || "",
      student_id: current.student_id || resultsPayload.payload.students[0]?.id || "",
      school_id: current.school_id || resultsPayload.payload.students[0]?.school_id || activeSchool.id,
    }));
    setError("");
  }, [section]);

  useEffect(() => {
    async function loadSession() {
      const supabase = createSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const activeToken = data.session?.access_token;

      if (!activeToken) {
        window.location.href = "/login?next=/school";
        return;
      }

      setToken(activeToken);
      await loadAll(activeToken);
    }

    loadSession();
  }, [loadAll]);

  function updateSchoolField(field: keyof typeof emptySchool, value: string) {
    setSchoolForm((current) => ({ ...current, [field]: value }));
  }

  function updateInstructorField(field: keyof typeof emptyInstructor, value: string | boolean) {
    setInstructorForm((current) => ({ ...current, [field]: value }));
  }

  function updateDocumentField(field: keyof typeof emptyDocument, value: string) {
    setDocumentForm((current) => ({ ...current, [field]: value }));
  }

  function updateResultField(field: keyof typeof emptyResult, value: string) {
    if (field === "tournament_id") {
      setResultCategories([]);
      setResultCategoryDrafts({});
      setResultForm((current) => ({ ...current, tournament_id: value, category: "" }));
      return;
    }

    if (field === "student_id") {
      const selectedStudent = students.find((student) => student.id === value);
      setResultCategories([]);
      setResultCategoryDrafts({});
      setResultForm((current) => ({
        ...current,
        student_id: value,
        school_id: selectedStudent?.school_id || school?.id || "",
      }));
      return;
    }

    setResultForm((current) => ({ ...current, [field]: value }));
  }

  function toggleResultCategory(category: string, checked: boolean) {
    setResultCategories((current) =>
      checked ? [...new Set([...current, category])] : current.filter((item) => item !== category),
    );
    setResultCategoryDrafts((current) => {
      if (checked) {
        return {
          ...current,
          [category]: current[category] ?? { medal: resultForm.medal, result_label: resultForm.result_label },
        };
      }

      const remaining = { ...current };
      delete remaining[category];
      return remaining;
    });
    setResultForm((current) => ({
      ...current,
      category: checked ? category : current.category === category ? "" : current.category,
    }));
  }

  function updateResultCategoryDraft(category: string, field: keyof CategoryResultDraft, value: string) {
    setResultCategoryDrafts((current) => ({
      ...current,
      [category]: {
        medal: current[category]?.medal ?? resultForm.medal,
        result_label: current[category]?.result_label ?? "",
        [field]: value,
      },
    }));
  }

  function updateRegistrationField(field: keyof typeof emptyRegistration, value: string) {
    if (field === "student_id") {
      const selectedStudent = students.find((student) => student.id === value);
      setRegistrationCategories([]);
      setRegistrationForm((current) => ({
        ...current,
        student_id: value,
        school_id: selectedStudent?.school_id || school?.id || "",
        category: "",
      }));
      return;
    }

    if (field === "tournament_id") {
      setRegistrationCategories([]);
      setRegistrationForm((current) => ({ ...current, tournament_id: value, category: "" }));
      return;
    }

    setRegistrationForm((current) => ({ ...current, [field]: value }));
  }

  function toggleRegistrationCategory(category: string, checked: boolean) {
    setRegistrationCategories((current) =>
      checked ? [...new Set([...current, category])] : current.filter((item) => item !== category),
    );
    setRegistrationForm((current) => ({
      ...current,
      category: checked ? category : current.category === category ? "" : current.category,
    }));
  }

  async function saveSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const response = await fetch("/api/school", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(schoolForm),
    });
    const payload = await response.json();
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to save school.");
      return;
    }

    await loadAll(token);
  }

  async function uploadSchoolLogo(file: File | null) {
    if (!file) return;

    setLogoBusy(true);
    setError("");

    const formData = new FormData();
    formData.append("logo", file);

    const response = await fetch("/api/school/logo", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const payload = await response.json();
    setLogoBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to upload school logo.");
      return;
    }

    setSchool(payload.school);
    setSchoolForm((current) => ({ ...current, logo_url: payload.logo_url ?? payload.school?.logo_url ?? "" }));
  }

  async function saveInstructor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const response = await fetch(editingInstructorId ? `/api/instructors/${editingInstructorId}` : "/api/instructors", {
      method: editingInstructorId ? "PATCH" : "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(instructorForm),
    });
    const payload = await response.json();
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to save instructor.");
      return;
    }

    setEditingInstructorId("");
    setInstructorForm({ ...emptyInstructor, school_id: school?.id || "" });
    await loadAll(token);
  }

  function editInstructor(instructor: Instructor) {
    setEditingInstructorId(instructor.id);
    setInstructorForm({
      school_id: instructor.school_id,
      full_name: instructor.full_name,
      email: instructor.email ?? "",
      phone: instructor.phone ?? "",
      certification_level: instructor.certification_level ?? "",
      rank: instructor.rank ?? instructor.certification_level ?? "",
      collar_level: instructor.collar_level ?? "",
      certification_date: instructor.certification_date ?? instructor.training_expires_at ?? "",
      training_status: instructor.training_status,
      training_expires_at: instructor.training_expires_at ?? instructor.certification_date ?? "",
      active: instructor.active,
    });
  }

  async function saveDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const formData = new FormData();
    Object.entries(documentForm).forEach(([key, value]) => formData.append(key, value));
    if (documentFile) formData.append("file", documentFile);

    const response = await fetch(
      editingDocumentId ? `/api/compliance-documents/${editingDocumentId}` : "/api/compliance-documents",
      {
        method: editingDocumentId ? "PATCH" : "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      },
    );
    const payload = await response.json();
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to save compliance document.");
      return;
    }

    setEditingDocumentId("");
    setDocumentFile(null);
    setDocumentForm({ ...emptyDocument, school_id: school?.id || "", requirement_id: requirements[0]?.id || "" });
    await loadAll(token);
  }

  function editDocument(document: ComplianceDocument) {
    setEditingDocumentId(document.id);
    setDocumentForm({
      school_id: document.school_id ?? school?.id ?? "",
      instructor_id: document.instructor_id ?? "",
      requirement_id: document.requirement_id ?? "",
      document_name: document.document_name,
      storage_path: document.storage_path ?? "",
      status: document.status,
      expires_at: document.expires_at ?? "",
    });
    setDocumentFile(null);
  }

  async function saveResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const categoriesToSave = editingResultId ? [resultForm.category].filter(Boolean) : resultCategories;

    if (categoriesToSave.length === 0) {
      setBusy(false);
      setError(editingResultId ? "Select a tournament category." : "Select at least one tournament category for this result.");
      return;
    }

    const responses = await Promise.all(
      categoriesToSave.map(async (category) => {
        const categoryDraft = resultCategoryDrafts[category] ?? {
          medal: resultForm.medal,
          result_label: resultForm.result_label,
        };
        const response = await fetch(
          editingResultId ? `/api/tournament-entries/${editingResultId}` : "/api/tournament-entries",
          {
            method: editingResultId ? "PATCH" : "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              ...resultForm,
              category,
              medal: categoryDraft.medal,
              result_label: categoryDraft.result_label,
            }),
          },
        );
        return { ok: response.ok, payload: await response.json().catch(() => ({})) };
      }),
    );
    setBusy(false);

    const failedResponse = responses.find((response) => !response.ok);
    if (failedResponse) {
      setError(failedResponse.payload.error ?? "Unable to save tournament result.");
      return;
    }

    setEditingResultId("");
    setResultCategories([]);
    setResultCategoryDrafts({});
    setResultForm({
      ...emptyResult,
      tournament_id: tournaments[0]?.id || "",
      student_id: students[0]?.id || "",
      school_id: students[0]?.school_id || school?.id || "",
    });
    await loadAll(token);
  }

  function editResult(entry: TournamentEntry) {
    setEditingResultId(entry.id);
    setResultCategories([]);
    setResultCategoryDrafts({});
    setResultForm({
      tournament_id: entry.tournament_id,
      student_id: entry.student_id,
      school_id: entry.school_id,
      category: entry.category ?? "",
      medal: entry.medal ?? "participation",
      result_label: entry.result_label ?? "",
      special_needs: entry.special_needs,
      status: entry.status,
    });
  }

  async function saveRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    const categoriesToRegister = editingRegistrationId
      ? [registrationForm.category].filter(Boolean)
      : registrationCategories.filter(
          (category) =>
            !entries.some(
              (entry) =>
                entry.tournament_id === registrationForm.tournament_id &&
                entry.student_id === registrationForm.student_id &&
                entry.category === category,
            ),
        );

    if (categoriesToRegister.length === 0) {
      setBusy(false);
      setError(editingRegistrationId ? "Select a tournament event." : "Select at least one new tournament event for this student.");
      return;
    }

    const responses = await Promise.all(
      categoriesToRegister.map(async (category) => {
        const response = await fetch(
          editingRegistrationId ? `/api/tournament-entries/${editingRegistrationId}` : "/api/tournament-entries",
          {
            method: editingRegistrationId ? "PATCH" : "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              ...registrationForm,
              category,
              medal: "",
              result_label: "",
              status: "registered",
            }),
          },
        );

        return {
          ok: response.ok,
          payload: await response.json(),
        };
      }),
    );
    setBusy(false);

    const failedResponse = responses.find((response) => !response.ok);

    if (failedResponse) {
      setError(failedResponse.payload.error ?? "Unable to save tournament registration.");
      return;
    }

    setEditingRegistrationId("");
    setRegistrationCategories([]);
    setRegistrationForm({
      ...emptyRegistration,
      tournament_id: registrationForm.tournament_id || tournaments[0]?.id || "",
      student_id: students[0]?.id || "",
      school_id: students[0]?.school_id || school?.id || "",
    });
    await loadAll(token);
  }

  function startRegistration(tournament: Tournament) {
    setEditingRegistrationId("");
    setRegistrationCategories([]);
    setRegistrationForm((current) => ({
      ...emptyRegistration,
      tournament_id: tournament.id,
      student_id: current.student_id || students[0]?.id || "",
      school_id: current.school_id || students[0]?.school_id || school?.id || "",
    }));
    window.setTimeout(() => registrationFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  function editRegistration(entry: TournamentEntry) {
    setEditingRegistrationId(entry.id);
    setRegistrationCategories(entry.category ? [entry.category] : []);
    setRegistrationForm({
      tournament_id: entry.tournament_id,
      student_id: entry.student_id,
      school_id: entry.school_id,
      category: entry.category ?? "",
      medal: "",
      result_label: "",
      special_needs: entry.special_needs,
      status: "registered",
    });
    window.setTimeout(() => registrationFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  async function deleteRegistration(entryId: string) {
    setBusy(true);
    setError("");

    const response = await fetch(`/api/tournament-entries/${entryId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to delete tournament registration.");
      return;
    }

    await loadAll(token);
  }

  async function clearResult(entryId: string) {
    setBusy(true);
    setError("");

    const response = await fetch(`/api/tournament-entries/${entryId}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ clear_result: true }),
    });
    const payload = await response.json().catch(() => ({}));
    setBusy(false);

    if (!response.ok) {
      setError(payload.error ?? "Unable to clear tournament result.");
      return;
    }

    await loadAll(token);
  }

  const sectionTitle = {
    overview: school?.name ?? "My school",
    details: "School information",
    instructors: "Instructors",
    compliance: "Compliance documents",
    results: "Tournament results",
    tournaments: "Tournament registration",
  }[section];

  const sectionDescription = {
    overview: "Update school details, instructor training, compliance, and tournament results.",
    details: "Update your school contact and registration information.",
    instructors: "Manage instructor details, certification, and training status.",
    compliance: "Record safeguarding, first aid, NQF, and instructor training documents.",
    results: "Add events and results for your school's students.",
    tournaments: "Register your school students for upcoming tournaments.",
  }[section];

  const studentStats = schoolStudents.reduce(
    (stats, student) => {
      stats.total += 1;

      if (student.gender === "male") stats.male += 1;
      if (student.gender === "female") stats.female += 1;

      const race = student.race || "Not recorded";
      stats.race[race] = (stats.race[race] ?? 0) + 1;

      const age = studentAge(student.date_of_birth);
      if (age === null || age < 4) stats.notInAgeGroups += 1;
      else if (age >= 4 && age <= 6) stats.littleDragons += 1;
      else if (age >= 7 && age <= 12) stats.karateKids += 1;
      else if (age >= 13) stats.teensAdults += 1;

      return stats;
    },
    {
      total: 0,
      male: 0,
      female: 0,
      littleDragons: 0,
      karateKids: 0,
      teensAdults: 0,
      notInAgeGroups: 0,
      race: {} as Record<string, number>,
    },
  );

  function documentStatus(document: ComplianceDocument | undefined) {
    if (!document) return "outstanding";
    if (document.status === "rejected") return "rejected";
    if (document.status === "expired") return "expired";
    if (document.expires_at) {
      const daysToExpiry = Math.ceil((Date.parse(document.expires_at) - todayTimestamp) / 86400000);
      if (daysToExpiry < 0) return "expired";
      if (document.status === "approved" && daysToExpiry <= 30) return "expiring";
    }
    return document.status;
  }

  function currentDocument(requirementId: string, instructorId: string | null) {
    const priority: Record<string, number> = { approved: 0, expiring: 0, submitted: 1, pending: 1, rejected: 2, expired: 2 };
    return documents.filter((item) => item.requirement_id === requirementId && (item.instructor_id ?? null) === instructorId)
      .sort((a, b) => (priority[documentStatus(a)] ?? 2) - (priority[documentStatus(b)] ?? 2) ||
        (b.expires_at ?? "").localeCompare(a.expires_at ?? ""))[0];
  }

  async function downloadDocument(id: string) {
    try {
      const response = await fetch(`/api/compliance-documents/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Unable to download certificate.");
      window.location.assign(payload.url);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to download certificate.");
    }
  }

  const complianceChecklist = [
    ...requirements
      .filter((requirement) => requirement.applies_to === "school")
      .map((requirement) => {
        const document = currentDocument(requirement.id, null);
        return {
          key: `school-${requirement.id}`,
          label: requirement.name,
          owner: school?.name ?? "School",
          document,
        };
      }),
    ...requirements
      .filter((requirement) => requirement.applies_to === "instructor")
      .flatMap((requirement) =>
        instructors.map((instructor) => {
          const document = currentDocument(requirement.id, instructor.id);
          return {
            key: `${instructor.id}-${requirement.id}`,
            label: requirement.name,
            owner: instructor.full_name,
            document,
          };
        }),
      ),
  ];

  function formatTournamentDate(value: string) {
    return new Date(value).toLocaleDateString("en-ZA", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  function formatFee(value: number) {
    return `R${value.toFixed(2)}`;
  }

  function csvCell(value: string | number | boolean | null | undefined) {
    const text = value === null || value === undefined ? "" : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  }

  function fileSafeName(value: string) {
    return value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "tournament-events";
  }

  function formatGender(value: string | null | undefined) {
    if (!value) return "Not recorded";
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function formatResult(value: string | null | undefined) {
    if (!value) return "Pending result";
    return value
      .split(/[_\s-]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }

  function entryStudentName(entry: TournamentEntry) {
    return `${entry.students?.first_name ?? ""} ${entry.students?.last_name ?? ""}`.trim() || "Unknown student";
  }

  function entryResultLabel(entry: TournamentEntry) {
    return entry.result_label || formatResult(entry.medal);
  }

  function entryHasResult(entry: TournamentEntry) {
    return Boolean(entry.medal || entry.result_label);
  }

  function controlsForTournament(tournamentId: string) {
    return tournamentControls[tournamentId] ?? defaultTournamentControls;
  }

  function updateTournamentControl<K extends keyof SchoolTournamentControls>(
    tournamentId: string,
    key: K,
    value: SchoolTournamentControls[K],
  ) {
    setTournamentControls((current) => ({
      ...current,
      [tournamentId]: {
        ...defaultTournamentControls,
        ...current[tournamentId],
        [key]: value,
      },
    }));
  }

  function uniqueEntryValues(tournamentEntries: TournamentEntry[], selector: (entry: TournamentEntry) => string) {
    return Array.from(new Set(tournamentEntries.map(selector).filter(Boolean))).sort((a, b) => a.localeCompare(b));
  }

  function countBy(tournamentEntries: TournamentEntry[], selector: (entry: TournamentEntry) => string) {
    return tournamentEntries.reduce<Record<string, number>>((counts, entry) => {
      const key = selector(entry);
      counts[key] = (counts[key] ?? 0) + 1;
      return counts;
    }, {});
  }

  function sortedCountEntries(counts: Record<string, number>) {
    return Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function sortedMedalCountEntries(counts: Record<string, number>) {
    return Object.entries(counts).sort((a, b) => {
      const aIndex = medalDisplayOrder.indexOf(a[0]);
      const bIndex = medalDisplayOrder.indexOf(b[0]);
      const safeAIndex = aIndex === -1 ? medalDisplayOrder.length : aIndex;
      const safeBIndex = bIndex === -1 ? medalDisplayOrder.length : bIndex;
      return safeAIndex - safeBIndex || a[0].localeCompare(b[0]);
    });
  }

  function filteredAndSortedEntries(tournament: Tournament, tournamentEntries: TournamentEntry[]) {
    const controls = controlsForTournament(tournament.id);

    return tournamentEntries
      .filter((entry) => {
        if (controls.missingResults && entryHasResult(entry)) return false;
        if (controls.category && entry.category !== controls.category) return false;
        if (controls.result && formatResult(entry.medal) !== controls.result) return false;
        return true;
      })
      .sort((a, b) => {
        if (controls.sort === "category") return (a.category ?? "").localeCompare(b.category ?? "");
        if (controls.sort === "result") return entryResultLabel(a).localeCompare(entryResultLabel(b));
        if (controls.sort === "points") return Number(b.points ?? 0) - Number(a.points ?? 0);
        if (controls.sort === "age") {
          return Number(studentAgeForTournament(b.students?.date_of_birth, tournament)) - Number(studentAgeForTournament(a.students?.date_of_birth, tournament));
        }
        if (controls.sort === "rank") return (a.students?.belt_rank ?? "").localeCompare(b.students?.belt_rank ?? "");
        return entryStudentName(a).localeCompare(entryStudentName(b));
      });
  }

  function tournamentStats(tournament: Tournament, tournamentEntries: TournamentEntry[]) {
    const studentIds = new Set(tournamentEntries.map((entry) => entry.student_id).filter(Boolean));

    return {
      students: studentIds.size,
      entries: tournamentEntries.length,
      resulted: tournamentEntries.filter(entryHasResult).length,
      missing: tournamentEntries.filter((entry) => !entryHasResult(entry)).length,
      points: tournamentEntries.reduce((total, entry) => total + Number(entry.points ?? 0), 0),
      specialNeeds: tournamentEntries.filter((entry) => entry.special_needs).length,
      totalFees: totalFeeForEntries(tournament, tournamentEntries),
    };
  }

  function topSchoolStudents(tournamentEntries: TournamentEntry[]) {
    const grouped = tournamentEntries.reduce<
      Record<string, { name: string; entries: number; points: number; results: Record<string, number> }>
    >((studentsById, entry) => {
      const key = entry.student_id || entryStudentName(entry);
      const current = studentsById[key] ?? {
        name: entryStudentName(entry),
        entries: 0,
        points: 0,
        results: {},
      };

      current.entries += 1;
      current.points += Number(entry.points ?? 0);
      current.results[formatResult(entry.medal)] = (current.results[formatResult(entry.medal)] ?? 0) + 1;
      studentsById[key] = current;
      return studentsById;
    }, {});

    return Object.values(grouped)
      .sort((a, b) => b.points - a.points || b.entries - a.entries || a.name.localeCompare(b.name))
      .slice(0, 10);
  }

  function tournamentCategoryList(tournamentId: string) {
    const tournament = tournaments.find((item) => item.id === tournamentId);
    return tournament?.tournament_categories?.length ? tournament.tournament_categories : [...tournamentCategories];
  }

  function feeRule(tournament: Tournament) {
    return {
      baseFee: Number(tournament.fee_structure?.base_fee ?? 0),
      includedEvents: Math.max(1, Number(tournament.fee_structure?.included_events ?? 1) || 1),
      additionalEventFee: Number(tournament.fee_structure?.additional_event_fee ?? 0),
    };
  }

  function feeSummary(tournament: Tournament) {
    const rule = feeRule(tournament);

    if (rule.baseFee <= 0) return "No fees set yet.";
    return `First ${rule.includedEvents} event${rule.includedEvents === 1 ? "" : "s"}: ${formatFee(rule.baseFee)} | Each additional event: ${formatFee(rule.additionalEventFee)}`;
  }

  function feeForStudentEntries(tournament: Tournament, entryCount: number) {
    if (entryCount <= 0) return 0;

    const rule = feeRule(tournament);
    if (rule.baseFee <= 0) return 0;

    const additionalEntries = Math.max(0, entryCount - rule.includedEvents);
    return rule.baseFee + additionalEntries * rule.additionalEventFee;
  }

  function totalFeeForEntries(tournament: Tournament, tournamentEntries: TournamentEntry[]) {
    const entriesByStudent = tournamentEntries.reduce<Record<string, number>>((grouped, entry) => {
      grouped[entry.student_id] = (grouped[entry.student_id] ?? 0) + 1;
      return grouped;
    }, {});

    return Object.values(entriesByStudent).reduce((total, entryCount) => total + feeForStudentEntries(tournament, entryCount), 0);
  }

  function feePaymentForTournament(tournamentId: string, schoolId: string | null | undefined) {
    if (!schoolId) return null;
    return feePayments.find((payment) => payment.tournament_id === tournamentId && payment.school_id === schoolId) ?? null;
  }

  function exportEntriesCsv(tournament: Tournament | null, tournamentEntries: TournamentEntry[]) {
    const rows = [
      ["Tournament", "Date", "Venue", "Student", "Age", "Gender", "Rank", "Category", "Special needs", "Status", "Result", "Points"],
      ...tournamentEntries.map((entry) => {
        const entryTournament = tournament ?? tournaments.find((item) => item.id === entry.tournament_id) ?? null;
        return [
          entryTournament?.name ?? entry.tournaments?.name ?? "",
          entryTournament?.starts_at ? formatTournamentDate(entryTournament.starts_at) : "",
          entryTournament?.venue ?? "",
          `${entry.students?.first_name ?? ""} ${entry.students?.last_name ?? ""}`.trim(),
          studentAgeForTournament(entry.students?.date_of_birth, entryTournament),
          formatGender(entry.students?.gender),
          entry.students?.belt_rank ?? "",
          entry.category ?? "",
          entry.special_needs ? "Yes" : "No",
          entry.status,
          entry.result_label || entry.medal || "Pending result",
          entry.points ?? 0,
        ];
      }),
      [],
      ["Total fees", "", "", "", "", "", "", "", "", "", "", tournament ? formatFee(totalFeeForEntries(tournament, tournamentEntries)) : ""],
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileSafeName(tournament?.name ?? "all-tournament-events")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const upcomingTournaments = tournaments
    .filter((tournament) => new Date(tournament.starts_at).getTime() >= todayTimestamp)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());

  const resultGroups = tournaments
    .map((tournament) => {
      const tournamentEntries = entries.filter((entry) => entry.tournament_id === tournament.id);

      return {
        tournament,
        entries: tournamentEntries,
        points: tournamentEntries.reduce((total, entry) => total + Number(entry.points ?? 0), 0),
      };
    })
    .filter((group) => group.entries.length > 0);

  const registrationGroups = tournaments
    .map((tournament) => {
      const tournamentEntries = entries.filter((entry) => entry.tournament_id === tournament.id);

      return {
        tournament,
        entries: tournamentEntries,
      };
    })
    .filter((group) => group.entries.length > 0);

  function renderSchoolTournamentPanel(
    tournament: Tournament,
    tournamentEntries: TournamentEntry[],
    index: number,
    mode: "results" | "registrations",
  ) {
    const controls = controlsForTournament(tournament.id);
    const visibleEntries = filteredAndSortedEntries(tournament, tournamentEntries);
    const stats = tournamentStats(tournament, tournamentEntries);
    const visibleStats = tournamentStats(tournament, visibleEntries);
    const feePayment = feePaymentForTournament(tournament.id, school?.id);
    const feePaymentStatus = feePayment?.status ?? "outstanding";
    const categoryOptions = uniqueEntryValues(tournamentEntries, (entry) => entry.category ?? "");
    const resultOptions = uniqueEntryValues(tournamentEntries, (entry) => formatResult(entry.medal));
    const categoryCounts = sortedCountEntries(countBy(tournamentEntries, (entry) => entry.category ?? "No category"));
    const resultCounts = sortedCountEntries(countBy(tournamentEntries, (entry) => formatResult(entry.medal)));
    const topStudents = topSchoolStudents(tournamentEntries);
    const showRegistrationActions = mode === "registrations";

    return (
      <details className="tournament-group" key={tournament.id} open={index === 0}>
        <summary>
          <span>
            <strong>{tournament.name}</strong>
            <small>{formatTournamentDate(tournament.starts_at)} | {tournament.venue ?? "No venue"}</small>
          </span>
          <span className="tournament-summary-counts">
            <b>{stats.students}</b> students
            <b>{stats.entries}</b> events
            <b>{stats.points}</b> points
            {mode === "registrations" ? <b>{formatFee(stats.totalFees)}</b> : null}
            {mode === "registrations" ? <span className={`status-pill status-${feePaymentStatus}`}>{feePaymentStatus}</span> : null}
          </span>
        </summary>

        <div className="tournament-insights">
          <dl className="tournament-mini-grid">
            <div><dt>Students</dt><dd>{stats.students}</dd></div>
            <div><dt>Events</dt><dd>{stats.entries}</dd></div>
            <div><dt>Results captured</dt><dd>{stats.resulted}</dd></div>
            <div><dt>Missing results</dt><dd>{stats.missing}</dd></div>
            <div><dt>Points</dt><dd>{stats.points}</dd></div>
            <div><dt>Special needs</dt><dd>{stats.specialNeeds}</dd></div>
            {mode === "registrations" ? <div><dt>Total fees</dt><dd>{formatFee(stats.totalFees)}</dd></div> : null}
            {mode === "registrations" ? (
              <div>
                <dt>Payment</dt>
                <dd>
                  <span className={`status-pill status-${feePaymentStatus}`}>{feePaymentStatus}</span>
                </dd>
              </div>
            ) : null}
          </dl>

          <div className="tournament-stat-columns">
            <article className="stat-breakdown-card">
              <h4>Categories</h4>
              <div className="stat-chip-list">
                {categoryCounts.map(([category, count]) => <span key={category}>{category}: {count}</span>)}
              </div>
            </article>
            <article className="stat-breakdown-card">
              <h4>Results</h4>
              <div className="result-chip-list">
                {sortedMedalCountEntries(Object.fromEntries(resultCounts)).map(([result, count]) => (
                  <span className={`result-chip result-${result.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} key={result}>
                    <b>{count}</b>
                    {result}
                  </span>
                ))}
              </div>
            </article>
          </div>

          <article className="tournament-top-list">
            <h4>Top students from your school</h4>
            {topStudents.length === 0 ? (
              <p className="muted">No student events yet.</p>
            ) : (
              <div className="responsive-table compact-table">
                <table>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Events</th>
                      <th>Points</th>
                      <th>Results</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topStudents.map((student) => (
                      <tr key={student.name}>
                        <td>{student.name}</td>
                        <td>{student.entries}</td>
                        <td>{student.points}</td>
                        <td>
                          <div className="inline-result-list">
                            {sortedMedalCountEntries(student.results).map(([result, count]) => (
                              <span className={`inline-result-tag result-${result.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} key={result}>
                                {result}: {count}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          <div className="tournament-table-controls">
            <label>
              Sort by
              <select
                value={controls.sort}
                onChange={(event) => updateTournamentControl(tournament.id, "sort", event.target.value as SchoolTournamentSortKey)}
              >
                <option value="student">Student</option>
                <option value="category">Category</option>
                <option value="result">Result</option>
                <option value="points">Points</option>
                <option value="age">Age</option>
                <option value="rank">Rank</option>
              </select>
            </label>
            <label>
              Category
              <select value={controls.category} onChange={(event) => updateTournamentControl(tournament.id, "category", event.target.value)}>
                <option value="">All categories</option>
                {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label>
              Result
              <select value={controls.result} onChange={(event) => updateTournamentControl(tournament.id, "result", event.target.value)}>
                <option value="">All results</option>
                {resultOptions.map((result) => <option key={result} value={result}>{result}</option>)}
              </select>
            </label>
            <label className="checkbox-label tournament-filter-check">
              <input
                checked={controls.missingResults}
                onChange={(event) => updateTournamentControl(tournament.id, "missingResults", event.target.checked)}
                type="checkbox"
              />
              Missing results only
            </label>
            <button className="secondary-button compact" disabled={visibleEntries.length === 0} onClick={() => exportEntriesCsv(tournament, visibleEntries)} type="button">
              Export shown events
            </button>
          </div>
          <p className="small-note">Showing {visibleEntries.length} of {tournamentEntries.length} events. Visible total fees: {formatFee(visibleStats.totalFees)}.</p>
        </div>

        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Age</th>
                <th>Gender</th>
                <th>Rank</th>
                <th>Category</th>
                <th>Special needs</th>
                {showRegistrationActions ? <th>Status</th> : null}
                <th>Result</th>
                <th>Points</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={showRegistrationActions ? 10 : 9}>No events match the current filters.</td>
                </tr>
              ) : (
                visibleEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entryStudentName(entry)}</td>
                    <td>{studentAgeForTournament(entry.students?.date_of_birth, tournament)}</td>
                    <td>{formatGender(entry.students?.gender)}</td>
                    <td>{entry.students?.belt_rank ?? "No rank"}</td>
                    <td>{entry.category ?? "No category"}</td>
                    <td>{entry.special_needs ? "Yes" : "No"}</td>
                    {showRegistrationActions ? <td>{entry.status}</td> : null}
                    <td>{entryHasResult(entry) ? entryResultLabel(entry) : "Pending result"}</td>
                    <td>{entry.points ?? 0}</td>
                    <td>
                      <div className="row-actions">
                        {showRegistrationActions ? (
                          <>
                            <button className="secondary-button compact" onClick={() => editRegistration(entry)} type="button">Edit</button>
                            <button className="danger-button compact" disabled={busy} onClick={() => deleteRegistration(entry.id)} type="button">Delete</button>
                          </>
                        ) : (
                          <>
                            <button className="secondary-button compact" onClick={() => editResult(entry)} type="button">Edit</button>
                            <button className="danger-button compact" disabled={busy || !entryHasResult(entry)} onClick={() => clearResult(entry.id)} type="button">Clear result</button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </details>
    );
  }

  function studentAgeGroupHref(ageGroup: string) {
    const schoolParam = school?.id ? `school_id=${school.id}&` : "";
    return `/students?${schoolParam}age_group=${ageGroup}`;
  }

  function renderHeader() {
    return (
      <>
      <header className="page-header">
        <div>
          <BrandMark compact />
          <p className="eyebrow">School workspace</p>
          <h1>{sectionTitle}</h1>
          <p className="muted">{school?.name ? `${school.name} | ${sectionDescription}` : sectionDescription}</p>
        </div>
        <div className="row-actions">
          <Link className="secondary-button compact" href="/school">School sections</Link>
          <Link className="secondary-button compact" href="/dashboard">Dashboard</Link>
          <SignOutButton />
        </div>
      </header>
      {workspaceRole === "school_owner" || workspaceRole === "instructor" ? <SchoolNavigation instructor={workspaceRole === "instructor"} /> : null}
      </>
    );
  }

  const errorBlock = error ? <section className="content-shell"><p className="form-error">{error}</p></section> : null;

  if (section === "details") {
    return (
      <main className="app-page">
        {renderHeader()}
        {errorBlock}
        <section className="two-column-workspace">
          <form className="admin-form" onSubmit={saveSchool}>
            <h2>School information</h2>
            <label>School name<input value={schoolForm.name} onChange={(event) => updateSchoolField("name", event.target.value)} required /></label>
            <label>Registration number<input value={schoolForm.registration_number} onChange={(event) => updateSchoolField("registration_number", event.target.value)} /></label>
            <label>City<input value={schoolForm.city} onChange={(event) => updateSchoolField("city", event.target.value)} /></label>
            <label>Address<input value={schoolForm.address} onChange={(event) => updateSchoolField("address", event.target.value)} /></label>
            <label>Contact email<input type="email" value={schoolForm.contact_email} onChange={(event) => updateSchoolField("contact_email", event.target.value)} /></label>
            <label>Contact phone<input value={schoolForm.contact_phone} onChange={(event) => updateSchoolField("contact_phone", event.target.value)} /></label>
            <div className="logo-upload-block">
              <div className="school-logo-preview">
                {schoolForm.logo_url ? (
                  <img src={schoolForm.logo_url} alt={`${schoolForm.name || "School"} logo preview`} />
                ) : (
                  <span>Logo preview</span>
                )}
              </div>
              <label>School logo<input accept="image/png,image/jpeg,image/webp" disabled={!school || logoBusy} type="file" onChange={(event) => uploadSchoolLogo(event.target.files?.[0] ?? null)} /></label>
              <p className="muted">PNG, JPG, or WebP. Maximum 3MB.</p>
            </div>
            <button className="primary-button compact" disabled={busy || !school} type="submit">Save school</button>
          </form>

          <section className="stat-panel">
            <h2>School stats</h2>
            <div className="stat-grid">
              <article><strong>{studentStats.total}</strong><span>Total students</span></article>
              <article><strong>{studentStats.male}</strong><span>Male students</span></article>
              <article><strong>{studentStats.female}</strong><span>Female students</span></article>
              <Link href={studentAgeGroupHref("little_dragons")}><strong>{studentStats.littleDragons}</strong><span>Little Dragons 4-6</span></Link>
              <Link href={studentAgeGroupHref("karate_kids")}><strong>{studentStats.karateKids}</strong><span>Karate Kids 7-12</span></Link>
              <Link href={studentAgeGroupHref("teens_adults")}><strong>{studentStats.teensAdults}</strong><span>Teens and Adults 13+</span></Link>
              <Link href={studentAgeGroupHref("not_grouped")}><strong>{studentStats.notInAgeGroups}</strong><span>No DOB / under 4</span></Link>
            </div>
            <h3>Race</h3>
            <p className="muted">
              {Object.entries(studentStats.race).length
                ? Object.entries(studentStats.race).map(([race, count]) => `${race}: ${count}`).join(" | ")
                : "No race data recorded yet."}
            </p>
          </section>

          <section className="stat-panel">
            <h2>Submitted compliance</h2>
            {documents.length === 0 ? (
              <p className="muted">No compliance documents submitted yet.</p>
            ) : (
              documents.map((document) => (
                <article className="mini-row" key={document.id}>
                  <strong>{document.document_name}</strong>
                  <span>{document.compliance_requirements?.name ?? "General"} | {document.status}</span>
                </article>
              ))
            )}
          </section>
        </section>
      </main>
    );
  }

  if (section === "instructors") {
    return (
      <main className="app-page">
        {renderHeader()}
        {errorBlock}
        <section className="two-column-workspace">
          <form className="admin-form" onSubmit={saveInstructor}>
            <h2>{editingInstructorId ? "Edit instructor" : "Add instructor"}</h2>
            <label>Name<input value={instructorForm.full_name} onChange={(event) => updateInstructorField("full_name", event.target.value)} required /></label>
            <label>Email<input type="email" value={instructorForm.email} onChange={(event) => updateInstructorField("email", event.target.value)} /></label>
            <label>Phone<input value={instructorForm.phone} onChange={(event) => updateInstructorField("phone", event.target.value)} /></label>
            <label>Rank<select value={instructorForm.rank} onChange={(event) => updateInstructorField("rank", event.target.value)}><option value="">Select rank</option>{instructorRanks.map((rank) => <option key={rank} value={rank}>{rank}</option>)}</select></label>
            <label>Collar level<select value={instructorForm.collar_level} onChange={(event) => updateInstructorField("collar_level", event.target.value)}><option value="">Select collar</option>{collarLevels.map((collar) => <option key={collar} value={collar}>{collar}</option>)}</select></label>
            <label>Training status<select value={instructorForm.training_status} onChange={(event) => updateInstructorField("training_status", event.target.value)}><option value="pending">pending</option><option value="current">current</option><option value="expired">expired</option><option value="in_training">in training</option></select></label>
            <label>Certification date<input type="date" value={instructorForm.certification_date} onChange={(event) => updateInstructorField("certification_date", event.target.value)} /></label>
            <button className="primary-button compact" disabled={busy || !school} type="submit">{editingInstructorId ? "Save instructor" : "Add instructor"}</button>
          </form>

          <section className="table-list">
            {instructors.map((instructor) => (
              <article className="list-row" key={instructor.id}>
                <div>
                  <h2>{instructor.full_name}</h2>
                  <dl className="detail-grid">
                    <div><dt>Rank</dt><dd>{instructor.rank ?? instructor.certification_level ?? "No rank"}</dd></div>
                    <div><dt>Collar</dt><dd>{instructor.collar_level ?? "Not recorded"}</dd></div>
                    <div><dt>Training</dt><dd>{instructor.training_status}</dd></div>
                    <div><dt>Certified</dt><dd>{instructor.certification_date ?? instructor.training_expires_at ?? "Not recorded"}</dd></div>
                  </dl>
                </div>
                <button className="secondary-button compact" onClick={() => editInstructor(instructor)} type="button">Edit</button>
              </article>
            ))}
          </section>
        </section>
      </main>
    );
  }

  if (section === "compliance") {
    return (
      <main className="app-page">
        {renderHeader()}
        {errorBlock}
        <section className="content-shell table-list">
          <h2>Required documents</h2>
          {complianceChecklist.length === 0 ? (
            <article className="empty-state">No active compliance requirements yet.</article>
          ) : (
            complianceChecklist.map((item) => (
              <article className="list-row" key={item.key}>
                <div>
                  <h2>{item.label}</h2>
                  <dl className="detail-grid">
                    <div><dt>Owner</dt><dd>{item.owner}</dd></div>
                    <div><dt>File</dt><dd>{item.document?.file_name ?? "No file submitted"}</dd></div>
                  </dl>
                </div>
                <span className={`status-pill status-${documentStatus(item.document)}`}>
                  {documentStatus(item.document)}
                </span>
              </article>
            ))
          )}
        </section>
        <section className="two-column-workspace">
          <form className="admin-form" onSubmit={saveDocument}>
            <h2>{editingDocumentId ? "Edit document" : "Add document"}</h2>
            <label>Requirement<select value={documentForm.requirement_id} onChange={(event) => updateDocumentField("requirement_id", event.target.value)}><option value="">None</option>{requirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{requirement.name}</option>)}</select></label>
            <label>Instructor<select value={documentForm.instructor_id} onChange={(event) => updateDocumentField("instructor_id", event.target.value)}><option value="">School level</option>{documentInstructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.full_name}</option>)}</select></label>
            <label>Document name<input value={documentForm.document_name} onChange={(event) => updateDocumentField("document_name", event.target.value)} required /></label>
            <label>Document file<input accept=".pdf,.doc,.docx,image/png,image/jpeg,image/webp" type="file" onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)} /></label>
            <p className="small-note">New and updated documents are submitted for admin review.</p>
            <label>Expiry<input type="date" value={documentForm.expires_at} onChange={(event) => updateDocumentField("expires_at", event.target.value)} /></label>
            <button className="primary-button compact" disabled={busy || !school} type="submit">{editingDocumentId ? "Save document" : "Add document"}</button>
          </form>

          <section className="table-list">
            {documents.map((document) => (
              <article className="list-row" key={document.id}>
                <div>
                  <h2>{document.document_name}</h2>
                  <dl className="detail-grid">
                    <div><dt>Requirement</dt><dd>{document.compliance_requirements?.name ?? "General"}</dd></div>
                    <div><dt>Status</dt><dd>{document.status}</dd></div>
                    <div><dt>File</dt><dd>{document.file_name ?? "No file"}</dd></div>
                    <div><dt>Expiry</dt><dd>{document.expires_at ?? "No expiry"}</dd></div>
                  </dl>
                </div>
                <div className="row-actions">
                  {document.file_name ? <button className="secondary-button compact" onClick={() => downloadDocument(document.id)} type="button">Download</button> : null}
                  <button className="secondary-button compact" onClick={() => editDocument(document)} type="button">Edit</button>
                </div>
              </article>
            ))}
          </section>
        </section>
      </main>
    );
  }

  if (section === "results") {
    return (
      <main className="app-page">
        {renderHeader()}
        {errorBlock}
        <section className="section-title">
          <h2>Upcoming tournaments</h2>
          <p>Tournaments open to schools for events and results.</p>
        </section>
        <section className="tournament-card-grid">
          {upcomingTournaments.length === 0 ? (
            <article className="empty-state">No upcoming tournaments recorded yet.</article>
          ) : (
            upcomingTournaments.map((tournament) => (
              <article className="tournament-card" key={tournament.id}>
                <div className="tournament-card-header">
                  <div>
                    <h2>{tournament.name}</h2>
                    <p>{tournament.venue ?? "No venue"}</p>
                  </div>
                  <span className="status-pill">{tournament.provinces?.name ?? "National"}</span>
                </div>
                <dl className="tournament-mini-grid">
                  <div><dt>Date</dt><dd>{formatTournamentDate(tournament.starts_at)}</dd></div>
                  <div><dt>Registration closes</dt><dd>{tournament.registration_closes_at ? formatTournamentDate(tournament.registration_closes_at) : "Not set"}</dd></div>
                  <div><dt>Age rule</dt><dd>{ageBasisLabel(tournament.age_calculation_basis)}</dd></div>
                </dl>
                <p className="small-note">{feeSummary(tournament)}</p>
              </article>
            ))
          )}
        </section>

        <section className="tournament-accordion-list">
          <details className="collapsible-form-panel" open={Boolean(editingResultId)}>
            <summary>
              <span>
                <strong>{editingResultId ? "Edit result" : "Add result"}</strong>
                <small>Select a tournament, student, categories, and results.</small>
              </span>
            </summary>
            <form className="admin-form" onSubmit={saveResult}>
              <label>Tournament<select value={resultForm.tournament_id} onChange={(event) => updateResultField("tournament_id", event.target.value)} required>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
              <label>Student<select value={resultForm.student_id} onChange={(event) => updateResultField("student_id", event.target.value)} required>{students.map((student) => <option key={student.id} value={student.id}>{student.first_name} {student.last_name}</option>)}</select></label>
              {editingResultId ? (
                <label>Category<select value={resultForm.category} onChange={(event) => updateResultField("category", event.target.value)} required><option value="">Select category</option>{tournamentCategoryList(resultForm.tournament_id).map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
              ) : (
                <fieldset style={{ border: "1px solid #d9dee7", borderRadius: 8, display: "grid", gap: 12, gridColumn: "1 / -1", padding: 16 }}>
                  <legend style={{ fontWeight: 800, padding: "0 6px" }}>Result categories</legend>
                  <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
                    {tournamentCategoryList(resultForm.tournament_id).map((category) => {
                      const isSelected = resultCategories.includes(category);
                      const draft = resultCategoryDrafts[category] ?? { medal: resultForm.medal, result_label: resultForm.result_label };

                      return (
                        <div key={category} style={{ border: "1px solid #d9dee7", borderRadius: 8, display: "grid", gap: 10, padding: 10 }}>
                          <label className="checkbox-label">
                            <input
                              checked={isSelected}
                              onChange={(event) => toggleResultCategory(category, event.target.checked)}
                              type="checkbox"
                            />
                            {category}
                          </label>
                          {isSelected ? (
                            <>
                              <label>
                                Result
                                <select value={draft.medal} onChange={(event) => updateResultCategoryDraft(category, "medal", event.target.value)}>
                                  {tournamentResults.map((result) => (
                                    <option key={result} value={result}>{result}</option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                Result note
                                <input value={draft.result_label} onChange={(event) => updateResultCategoryDraft(category, "result_label", event.target.value)} />
                              </label>
                              <p className="small-note">Points: {tournamentPointsForResult(draft.medal) ?? 0}</p>
                            </>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              )}
              {editingResultId ? (
                <>
                  <label>Result<select value={resultForm.medal} onChange={(event) => updateResultField("medal", event.target.value)}>{tournamentResults.map((result) => <option key={result} value={result}>{result}</option>)}</select></label>
                  <p className="small-note">Points will be calculated automatically: {tournamentPointsForResult(resultForm.medal) ?? 0} points.</p>
                  <label>Result note<input value={resultForm.result_label} onChange={(event) => updateResultField("result_label", event.target.value)} /></label>
                </>
              ) : null}
              <button className="primary-button compact" disabled={busy || tournaments.length === 0 || students.length === 0 || (!editingResultId && resultCategories.length === 0)} type="submit">{editingResultId ? "Save result" : "Add selected results"}</button>
            </form>
          </details>
        </section>

        <section className="section-title">
          <h2>Your results by tournament</h2>
          <p>Open a tournament to see and edit your school&apos;s recorded results.</p>
        </section>
        <section className="tournament-accordion-list">
          {resultGroups.length === 0 ? (
            <article className="empty-state">No tournament results recorded for your school yet.</article>
          ) : (
            resultGroups.map(({ tournament, entries: tournamentEntries }, index) =>
              renderSchoolTournamentPanel(tournament, tournamentEntries, index, "results"),
            )
          )}
        </section>
      </main>
    );
  }

  if (section === "tournaments") {
    return (
      <main className="app-page">
        {renderHeader()}
        {errorBlock}
        <section className="section-title">
          <h2>Upcoming tournaments</h2>
          <p>Select a tournament to register students and categories.</p>
        </section>
        <section className="tournament-card-grid">
          {upcomingTournaments.length === 0 ? (
            <article className="empty-state">No upcoming tournaments recorded yet.</article>
          ) : (
            upcomingTournaments.map((tournament) => (
              <article className="tournament-card" key={tournament.id}>
                <div className="tournament-card-header">
                  <div>
                    <h2>{tournament.name}</h2>
                    <p>{tournament.venue ?? "No venue"}</p>
                  </div>
                  <span className="status-pill">{tournament.provinces?.name ?? "National"}</span>
                </div>
                <dl className="tournament-mini-grid">
                  <div><dt>Date</dt><dd>{formatTournamentDate(tournament.starts_at)}</dd></div>
                  <div><dt>Registration closes</dt><dd>{tournament.registration_closes_at ? formatTournamentDate(tournament.registration_closes_at) : "Not set"}</dd></div>
                  <div><dt>Age rule</dt><dd>{ageBasisLabel(tournament.age_calculation_basis)}</dd></div>
                </dl>
                <p className="small-note">{feeSummary(tournament)}</p>
                <button className="secondary-button compact" disabled={students.length === 0} onClick={() => startRegistration(tournament)} type="button">
                  Register students
                </button>
              </article>
            ))
          )}
        </section>

        <section className="section-title">
          <h2>{editingRegistrationId ? "Edit registration" : "Register student"}</h2>
          <p>Choose one student, then select every tournament event/category they will enter.</p>
        </section>
        <form className="admin-form content-shell" onSubmit={saveRegistration} ref={registrationFormRef}>
          <label>Tournament<select value={registrationForm.tournament_id} onChange={(event) => updateRegistrationField("tournament_id", event.target.value)} required>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
          <label>Student<select value={registrationForm.student_id} onChange={(event) => updateRegistrationField("student_id", event.target.value)} required>{students.map((student) => <option key={student.id} value={student.id}>{student.first_name} {student.last_name}</option>)}</select></label>
          <label className="checkbox-label"><input checked={registrationForm.special_needs} onChange={(event) => setRegistrationForm((current) => ({ ...current, special_needs: event.target.checked }))} type="checkbox" /> Special needs</label>
          {editingRegistrationId ? (
            <label>Tournament event<select value={registrationForm.category} onChange={(event) => updateRegistrationField("category", event.target.value)} required><option value="">Select event</option>{tournamentCategoryList(registrationForm.tournament_id).map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
          ) : (
            <fieldset style={{ border: "1px solid #d9dee7", borderRadius: 8, display: "grid", gap: 12, gridColumn: "1 / -1", padding: 16 }}>
              <legend style={{ fontWeight: 800, padding: "0 6px" }}>Tournament events</legend>
              <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                {tournamentCategoryList(registrationForm.tournament_id).map((category) => {
                  const alreadyRegistered = entries.some(
                    (entry) =>
                      entry.tournament_id === registrationForm.tournament_id &&
                      entry.student_id === registrationForm.student_id &&
                      entry.category === category,
                  );

                  return (
                    <label className="checkbox-label" key={category} style={{ border: "1px solid #d9dee7", borderRadius: 8, padding: 10 }}>
                      <input
                        checked={registrationCategories.includes(category)}
                        disabled={alreadyRegistered}
                        onChange={(event) => toggleRegistrationCategory(category, event.target.checked)}
                        type="checkbox"
                      />
                      {category}{alreadyRegistered ? " (already registered)" : ""}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <button className="primary-button compact" disabled={busy || tournaments.length === 0 || students.length === 0 || (!editingRegistrationId && registrationCategories.length === 0)} type="submit">{editingRegistrationId ? "Save registration" : "Register selected events"}</button>
          {editingRegistrationId ? (
            <button className="secondary-button compact" onClick={() => { setEditingRegistrationId(""); setRegistrationCategories([]); }} type="button">Cancel edit</button>
          ) : null}
        </form>

        <section className="section-title">
          <h2>Your tournament registrations</h2>
          <p>Open a tournament to review your school&apos;s registered students and recorded results.</p>
          <button className="secondary-button compact" disabled={entries.length === 0} onClick={() => exportEntriesCsv(null, entries)} type="button">
            Export all events
          </button>
        </section>
        <section className="tournament-accordion-list">
          {registrationGroups.length === 0 ? (
            <article className="empty-state">No tournament registrations recorded for your school yet.</article>
          ) : (
            registrationGroups.map(({ tournament, entries: tournamentEntries }, index) =>
              renderSchoolTournamentPanel(tournament, tournamentEntries, index, "registrations"),
            )
          )}
        </section>
      </main>
    );
  }

  return (
    <main className={`app-page school-workspace school-focus-${section}`}>
      <header className="page-header">
        <div>
          <BrandMark compact />
          <p className="eyebrow">School workspace</p>
          <h1>{sectionTitle}</h1>
          <p className="muted">{school?.name && section !== "overview" ? `${school.name} | ${sectionDescription}` : sectionDescription}</p>
        </div>
        <div className="row-actions">
          {section !== "overview" ? <Link className="secondary-button compact" href="/school">All school tools</Link> : null}
          <Link className="secondary-button compact" href="/dashboard">Dashboard</Link>
          <SignOutButton />
        </div>
      </header>

      {error ? <section className="content-shell"><p className="form-error">{error}</p></section> : null}

      <section className="two-column-workspace school-primary-block">
        <form className="admin-form school-detail-panel" onSubmit={saveSchool}>
          <h2>School information</h2>
          <label>School name<input value={schoolForm.name} onChange={(event) => updateSchoolField("name", event.target.value)} required /></label>
          <label>Registration number<input value={schoolForm.registration_number} onChange={(event) => updateSchoolField("registration_number", event.target.value)} /></label>
          <label>City<input value={schoolForm.city} onChange={(event) => updateSchoolField("city", event.target.value)} /></label>
          <label>Address<input value={schoolForm.address} onChange={(event) => updateSchoolField("address", event.target.value)} /></label>
          <label>Contact email<input type="email" value={schoolForm.contact_email} onChange={(event) => updateSchoolField("contact_email", event.target.value)} /></label>
          <label>Contact phone<input value={schoolForm.contact_phone} onChange={(event) => updateSchoolField("contact_phone", event.target.value)} /></label>
          <div className="logo-upload-block">
            <div className="school-logo-preview">
              {schoolForm.logo_url ? (
                <img src={schoolForm.logo_url} alt={`${schoolForm.name || "School"} logo preview`} />
              ) : (
                <span>Logo preview</span>
              )}
            </div>
            <label>School logo<input accept="image/png,image/jpeg,image/webp" disabled={!school || logoBusy} type="file" onChange={(event) => uploadSchoolLogo(event.target.files?.[0] ?? null)} /></label>
            <p className="muted">PNG, JPG, or WebP. Maximum 3MB.</p>
          </div>
          <button className="primary-button compact" disabled={busy || !school} type="submit">Save school</button>
        </form>

        <section className="stat-panel school-detail-panel">
          <h2>School stats</h2>
          <div className="stat-grid">
            <article><strong>{studentStats.total}</strong><span>Total students</span></article>
            <article><strong>{studentStats.male}</strong><span>Male students</span></article>
            <article><strong>{studentStats.female}</strong><span>Female students</span></article>
            <Link href={studentAgeGroupHref("little_dragons")}><strong>{studentStats.littleDragons}</strong><span>Little Dragons 4-6</span></Link>
            <Link href={studentAgeGroupHref("karate_kids")}><strong>{studentStats.karateKids}</strong><span>Karate Kids 7-12</span></Link>
            <Link href={studentAgeGroupHref("teens_adults")}><strong>{studentStats.teensAdults}</strong><span>Teens and Adults 13+</span></Link>
            <Link href={studentAgeGroupHref("not_grouped")}><strong>{studentStats.notInAgeGroups}</strong><span>No DOB / under 4</span></Link>
          </div>
          <h3>Race</h3>
          <p className="muted">
            {Object.entries(studentStats.race).length
              ? Object.entries(studentStats.race).map(([race, count]) => `${race}: ${count}`).join(" | ")
              : "No race data recorded yet."}
          </p>
        </section>

        <section className="stat-panel school-detail-panel">
          <h2>Submitted compliance</h2>
          {documents.length === 0 ? (
            <p className="muted">No compliance documents submitted yet.</p>
          ) : (
            documents.map((document) => (
              <article className="mini-row" key={document.id}>
                <strong>{document.document_name}</strong>
                <span>{document.compliance_requirements?.name ?? "General"} | {document.status}</span>
              </article>
            ))
          )}
        </section>

        <form className="admin-form instructor-form-panel" onSubmit={saveInstructor}>
          <h2>{editingInstructorId ? "Edit instructor" : "Add instructor"}</h2>
          <label>Name<input value={instructorForm.full_name} onChange={(event) => updateInstructorField("full_name", event.target.value)} required /></label>
          <label>Email<input type="email" value={instructorForm.email} onChange={(event) => updateInstructorField("email", event.target.value)} /></label>
          <label>Phone<input value={instructorForm.phone} onChange={(event) => updateInstructorField("phone", event.target.value)} /></label>
          <label>Rank<select value={instructorForm.rank} onChange={(event) => updateInstructorField("rank", event.target.value)}><option value="">Select rank</option>{instructorRanks.map((rank) => <option key={rank} value={rank}>{rank}</option>)}</select></label>
          <label>Collar level<select value={instructorForm.collar_level} onChange={(event) => updateInstructorField("collar_level", event.target.value)}><option value="">Select collar</option>{collarLevels.map((collar) => <option key={collar} value={collar}>{collar}</option>)}</select></label>
          <label>Training status<select value={instructorForm.training_status} onChange={(event) => updateInstructorField("training_status", event.target.value)}><option value="pending">pending</option><option value="current">current</option><option value="expired">expired</option><option value="in_training">in training</option></select></label>
          <label>Certification date<input type="date" value={instructorForm.certification_date} onChange={(event) => updateInstructorField("certification_date", event.target.value)} /></label>
          <button className="primary-button compact" disabled={busy || !school} type="submit">{editingInstructorId ? "Save instructor" : "Add instructor"}</button>
        </form>
      </section>

      <section className="section-title compliance-block"><h2>Compliance Documents</h2><p>Record safeguarding, first aid, NQF, and instructor training documents. File upload storage will attach here later.</p></section>
      <section className="two-column-workspace compliance-block">
        <form className="admin-form" onSubmit={saveDocument}>
          <h2>{editingDocumentId ? "Edit document" : "Add document"}</h2>
          <label>Requirement<select value={documentForm.requirement_id} onChange={(event) => updateDocumentField("requirement_id", event.target.value)}><option value="">None</option>{requirements.map((requirement) => <option key={requirement.id} value={requirement.id}>{requirement.name}</option>)}</select></label>
          <label>Instructor<select value={documentForm.instructor_id} onChange={(event) => updateDocumentField("instructor_id", event.target.value)}><option value="">School level</option>{documentInstructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.full_name}</option>)}</select></label>
          <label>Document name<input value={documentForm.document_name} onChange={(event) => updateDocumentField("document_name", event.target.value)} required /></label>
          <label>Document file<input accept=".pdf,.doc,.docx,image/png,image/jpeg,image/webp" type="file" onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)} /></label>
            <p className="small-note">New and updated documents are submitted for admin review.</p>
          <label>Expiry<input type="date" value={documentForm.expires_at} onChange={(event) => updateDocumentField("expires_at", event.target.value)} /></label>
          <button className="primary-button compact" disabled={busy || !school} type="submit">{editingDocumentId ? "Save document" : "Add document"}</button>
        </form>
        <section className="table-list">
          {documents.map((document) => (
            <article className="list-row" key={document.id}>
              <div>
                <h2>{document.document_name}</h2>
                <dl className="detail-grid">
                  <div><dt>Requirement</dt><dd>{document.compliance_requirements?.name ?? "General"}</dd></div>
                  <div><dt>Status</dt><dd>{document.status}</dd></div>
                  <div><dt>File</dt><dd>{document.file_name ?? "No file"}</dd></div>
                  <div><dt>Expiry</dt><dd>{document.expires_at ?? "No expiry"}</dd></div>
                </dl>
              </div>
              <button className="secondary-button compact" onClick={() => editDocument(document)} type="button">Edit</button>
            </article>
          ))}
        </section>
      </section>

      <section className="section-title results-block"><h2>Tournament Results</h2><p>Add events and results for your school&apos;s students.</p></section>
      <section className="two-column-workspace results-block">
        <form className="admin-form" onSubmit={saveResult}>
          <h2>{editingResultId ? "Edit result" : "Add result"}</h2>
          <label>Tournament<select value={resultForm.tournament_id} onChange={(event) => updateResultField("tournament_id", event.target.value)} required>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
          <label>Student<select value={resultForm.student_id} onChange={(event) => updateResultField("student_id", event.target.value)} required>{students.map((student) => <option key={student.id} value={student.id}>{student.first_name} {student.last_name}</option>)}</select></label>
          {editingResultId ? (
            <label>Category<select value={resultForm.category} onChange={(event) => updateResultField("category", event.target.value)} required><option value="">Select category</option>{tournamentCategoryList(resultForm.tournament_id).map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
          ) : (
            <fieldset style={{ border: "1px solid #d9dee7", borderRadius: 8, display: "grid", gap: 12, gridColumn: "1 / -1", padding: 16 }}>
              <legend style={{ fontWeight: 800, padding: "0 6px" }}>Result categories</legend>
              <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
                {tournamentCategoryList(resultForm.tournament_id).map((category) => {
                  const isSelected = resultCategories.includes(category);
                  const draft = resultCategoryDrafts[category] ?? { medal: resultForm.medal, result_label: resultForm.result_label };

                  return (
                    <div key={category} style={{ border: "1px solid #d9dee7", borderRadius: 8, display: "grid", gap: 10, padding: 10 }}>
                      <label className="checkbox-label">
                        <input
                          checked={isSelected}
                          onChange={(event) => toggleResultCategory(category, event.target.checked)}
                          type="checkbox"
                        />
                        {category}
                      </label>
                      {isSelected ? (
                        <>
                          <label>
                            Result
                            <select value={draft.medal} onChange={(event) => updateResultCategoryDraft(category, "medal", event.target.value)}>
                              {tournamentResults.map((result) => (
                                <option key={result} value={result}>{result}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Result note
                            <input value={draft.result_label} onChange={(event) => updateResultCategoryDraft(category, "result_label", event.target.value)} />
                          </label>
                          <p className="small-note">Points: {tournamentPointsForResult(draft.medal) ?? 0}</p>
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}
          {editingResultId ? (
            <>
              <label>Result<select value={resultForm.medal} onChange={(event) => updateResultField("medal", event.target.value)}>{tournamentResults.map((result) => <option key={result} value={result}>{result}</option>)}</select></label>
              <p className="small-note">Points will be calculated automatically: {tournamentPointsForResult(resultForm.medal) ?? 0} points.</p>
              <label>Result note<input value={resultForm.result_label} onChange={(event) => updateResultField("result_label", event.target.value)} /></label>
            </>
          ) : null}
          <button className="primary-button compact" disabled={busy || tournaments.length === 0 || students.length === 0 || (!editingResultId && resultCategories.length === 0)} type="submit">{editingResultId ? "Save result" : "Add selected results"}</button>
        </form>
        <section className="table-list">
          {entries.map((entry) => (
            <article className="list-row" key={entry.id}>
              <div>
                <h2>{entry.students?.first_name} {entry.students?.last_name}</h2>
                <dl className="detail-grid">
                  <div><dt>Tournament</dt><dd>{entry.tournaments?.name ?? "Tournament"}</dd></div>
                  <div><dt>Category</dt><dd>{entry.category ?? "No category"}</dd></div>
                  <div><dt>Result</dt><dd>{entry.result_label || entry.medal || "Entered"}</dd></div>
                  <div><dt>Points</dt><dd>{entry.points ?? 0}</dd></div>
                </dl>
              </div>
              <div className="row-actions">
                <button className="secondary-button compact" onClick={() => editResult(entry)} type="button">Edit</button>
                <button className="danger-button compact" disabled={busy || (!entry.medal && !entry.result_label)} onClick={() => clearResult(entry.id)} type="button">Clear result</button>
              </div>
            </article>
          ))}
        </section>
      </section>

      <section className="section-title instructor-list-block"><h2>Instructors</h2></section>
      <section className="content-shell table-list instructor-list-block">
        {instructors.map((instructor) => (
          <article className="list-row" key={instructor.id}>
            <div>
              <h2>{instructor.full_name}</h2>
              <dl className="detail-grid">
                <div><dt>Rank</dt><dd>{instructor.rank ?? instructor.certification_level ?? "No rank"}</dd></div>
                <div><dt>Collar</dt><dd>{instructor.collar_level ?? "Not recorded"}</dd></div>
                <div><dt>Training</dt><dd>{instructor.training_status}</dd></div>
                <div><dt>Certified</dt><dd>{instructor.certification_date ?? instructor.training_expires_at ?? "Not recorded"}</dd></div>
              </dl>
            </div>
            <button className="secondary-button compact" onClick={() => editInstructor(instructor)} type="button">Edit</button>
          </article>
        ))}
      </section>
    </main>
  );
}

