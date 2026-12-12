import { NextResponse } from "next/server";
import {
  ForbiddenAdminError,
  UnauthorizedAdminError,
  requireAdminSession,
} from "@/lib/admin-auth";
import {
  DuplicateDocumentError,
  InvalidDocumentFormatError,
  listInvoicesForAdmin,
  uploadAndExtractInvoice,
} from "@/lib/repositories/invoices";

export async function GET(request: Request) {
  try {
    await requireAdminSession(request);
    return NextResponse.json({ invoices: listInvoicesForAdmin() });
  } catch (error) {
    if (error instanceof UnauthorizedAdminError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenAdminError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Error listando albaranes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAdminSession(request);
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Debe adjuntarse un archivo válido." }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "El archivo supera el límite de 10 MB." }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const invoice = await uploadAndExtractInvoice({
      fileBuffer: buffer,
      fileName: file.name || "albaran.pdf",
      uploadedBy: session.email,
    });

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    if (error instanceof UnauthorizedAdminError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenAdminError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof InvalidDocumentFormatError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof DuplicateDocumentError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("[admin/invoices] Error:", error);
    return NextResponse.json({ error: "Error procesando el albarán." }, { status: 500 });
  }
}
