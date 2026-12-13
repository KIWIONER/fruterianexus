import { NextResponse } from "next/server";
import { getInventoryRepository } from "@/lib/repositories/inventory";
import { getUserAccountRepository } from "@/lib/repositories/user-account";
import { UnauthorizedUserError, requireUserSession } from "@/lib/user-auth";

export async function GET(request: Request) {
  try {
    const session = await requireUserSession(request);
    const userRepo = getUserAccountRepository();
    const invRepo = getInventoryRepository();

    const [account, orders, subscriptions, allProducts] = await Promise.all([
      userRepo.findUserByEmail(session.email),
      userRepo.listOrdersByEmail(session.email),
      userRepo.listSubscriptionsByEmail(session.email),
      invRepo.listActiveProducts(),
    ]);

    const boxes = allProducts.filter((p) => p.category === "cajas");

    return NextResponse.json({
      user: {
        email: session.email,
        name: account?.name ?? session.name,
        defaultAddress: account?.defaultAddress ?? null,
      },
      orders,
      subscriptions,
      boxes,
    });
  } catch (err) {
    if (err instanceof UnauthorizedUserError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json(
      { error: "No se pudo cargar la información de tu cuenta." },
      { status: 500 }
    );
  }
}
