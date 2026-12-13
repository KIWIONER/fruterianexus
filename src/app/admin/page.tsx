import { requireAdminSession } from "@/lib/admin-auth";
import { getAdminOverviewData } from "@/lib/repositories/admin";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  let adminEmail: string | undefined;
  let initialData: Awaited<ReturnType<typeof getAdminOverviewData>> | undefined;
  let authenticated = false;

  try {
    const session = await requireAdminSession();
    initialData = await getAdminOverviewData();
    adminEmail = session.email;
    authenticated = true;
  } catch {
    authenticated = false;
  }

  return (
    <AdminDashboardClient
      initialAuthenticated={authenticated}
      adminEmail={adminEmail}
      initialData={initialData}
    />
  );
}
