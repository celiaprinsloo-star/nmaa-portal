"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sections = [
  ["/school/details", "My school"],
  ["/students", "Students"],
  ["/school/instructors", "Instructors"],
  ["/school/compliance", "Compliance"],
  ["/school/events", "Events"],
  ["/school/tournaments", "Registrations"],
  ["/school/results", "Results"],
  ["/school/orders", "Orders"],
  ["/school/invoices", "Invoices"],
  ["/resources", "Resources"],
];
const instructorSections = new Set(["/school/events", "/school/results", "/resources"]);

export default function SchoolNavigation({ instructor = false }: { instructor?: boolean }) {
  const pathname = usePathname();
  return <nav aria-label="School workspace" className="school-navigation">
    {sections.filter(([href]) => !instructor || instructorSections.has(href)).map(([href, label]) => (
      <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
    ))}
  </nav>;
}
