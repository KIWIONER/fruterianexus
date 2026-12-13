import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ForbiddenAdminError,
  UnauthorizedAdminError,
  requireAdminSession,
} from "@/lib/admin-auth";
import {
  InvoiceReviewError,
  approveInvoiceAndApplyStock,
} from "@/lib/repositories/invoices";

const ApproveInvoiceSchema = z
  .object({
    confirmMathOverride: z.boolean().optional(),
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAdminSession(request);
    const { id } = await context.params;
    let confirmMathOverride = false;
    const rawText = await request.text();
    if (rawText.trim()) {
      let body: unknown;
      try {
        body = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
      }
      const parsed = ApproveInvoiceSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
      }
      confirmMathOverride = Boolean(parsed.data.confirmMathOverride);
    }

    const invoice = await approveInvoiceAndApplyStock({
      invoiceId: id,
      reviewerEmail: session.email,
      confirmMathOverride,
    });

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
    return NextResponse.json({ error: "No se pudo aprobar el albarán." }, { status: 500 });
  }
}
