import { NextResponse } from "next/server";
import {
  ForbiddenAdminError,
  UnauthorizedAdminError,
  requireAdminSession,
} from "@/lib/admin-auth";
import { getAdminOverviewData } from "@/lib/repositories/admin";

export async function GET(request: Request) {
  try {
    await requireAdminSession(request);
    const overview = await getAdminOverviewData();
    return NextResponse.json(overview);
  } catch (error) {
    if (error instanceof UnauthorizedAdminError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenAdminError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error("[admin/overview] Error:", error);
    return NextResponse.json({ error: "Error cargando datos del panel." }, { status: 500 });
  }
}
