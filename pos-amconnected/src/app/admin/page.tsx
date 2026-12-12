import { AdminPanel } from "@/components/admin-panel";
import { needsSetupSecret } from "@/lib/setup-auth";
import "./admin.css";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  return (
    <main className="login-shell">
      <div className="login-shell-deco" aria-hidden />
      <AdminPanel needsSecret={needsSetupSecret()} />
    </main>
  );
}
