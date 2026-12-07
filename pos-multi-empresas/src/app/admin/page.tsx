import { AdminPanel } from "@/components/admin-panel";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  const needsSecret =
    process.env.ALLOW_INSECURE_LOCAL_SETUP?.trim() !== "1";

  return (
    <main className="login-shell admin-page">
      <div className="login-shell-deco" aria-hidden />
      <AdminPanel needsSecret={needsSecret} />
    </main>
  );
}
