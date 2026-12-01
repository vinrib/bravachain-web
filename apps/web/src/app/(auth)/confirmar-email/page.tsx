import { Suspense } from "react";
import { ConfirmEmailScreen } from "@/components/auth/confirm-email-screen";

export const metadata = {
  title: "Confirme seu e-mail · Bravachain",
  robots: { index: false, follow: false },
};

export default function ConfirmarEmailPage() {
  return (
    <Suspense fallback={null}>
      <ConfirmEmailScreen />
    </Suspense>
  );
}
