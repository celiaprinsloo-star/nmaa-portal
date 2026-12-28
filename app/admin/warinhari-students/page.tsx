import AdminGuard from "../AdminGuard";
import WarinHariSync from "./WarinHariSync";

export default function WarinHariStudentsPage() {
  return <AdminGuard><WarinHariSync /></AdminGuard>;
}
