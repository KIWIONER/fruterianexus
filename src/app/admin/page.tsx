import { requireAdminSession } from "@/lib/admin-auth";
import { getAdminOverviewData } from "@/lib/repositories/admin";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  try {
    const session = await requireAdminSession();
    const data = await getAdminOverviewData();
    return (
      <AdminDashboardClient
        initialAuthenticated={true}
        adminEmail={session.email}
        initialData={data}
      />
    );
  } catch {
    return <AdminDashboardClient initialAuthenticated={false} />;
  }
}
