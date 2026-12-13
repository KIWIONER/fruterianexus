import type { Metadata } from "next";
import { UserAccountClient } from "@/components/UserAccountClient";

export const metadata: Metadata = {
  title: "Mi Cuenta — Frutería Nexus",
  description: "Gestiona tus pedidos, suscripciones semanales y dirección de entrega.",
};

export default function UserAccountPage() {
  return <UserAccountClient />;
}
