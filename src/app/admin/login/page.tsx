import { redirect } from "next/navigation";
import { isOwnerLoginConfigured, isOwnerSignedIn } from "../../../lib/admin-auth";
import { loginOwner } from "../actions";
import AdminShell from "../admin-shell";
import LoginForm from "../login-form";

export default async function AdminLoginPage() {
  if (await isOwnerSignedIn()) redirect("/admin");

  return (
    <AdminShell>
      <LoginForm action={loginOwner} unavailable={!isOwnerLoginConfigured()} />
    </AdminShell>
  );
}
