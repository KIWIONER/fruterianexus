import { NextResponse } from "next/server";
import {
  ForbiddenAdminError,
  UnauthorizedAdminError,
  requireAdminSession,
} from "@/lib/admin-auth";
import { InvoiceReviewError, rejectInvoice } from "@/lib/repositories/invoices";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession(request);
    const { id } = await context.params;
    const invoice = rejectInvoice(id, session.email);
    return NextResponse.json({ invoice });
  } catch (error) {
    if (error instanceof UnauthorizedAdminError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenAdminError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof InvoiceReviewError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: "No se pudo rechazar el albarán." }, { status: 500 });
  }
}
