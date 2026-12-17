import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";

import { FormLogin } from "@/components/form-login";

export const metadata: Metadata = { title: "Entrar" };

/** Tela de login: cobre a página inteira (por cima da barra lateral do layout). */
export default function PaginaLogin() {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-linear-to-b from-marinho to-oceano px-4">
      <div className="w-full max-w-sm rounded-2xl bg-(--color-superficie) p-8 shadow-xl">
        <Image
          src="/logo-bmn-black.svg"
          alt="BMN Contabilidade Estratégica"
          width={395}
          height={203}
          priority
          className="mx-auto h-16 w-auto"
        />
        <h1 className="mt-6 text-center text-lg font-semibold text-tinta">Painel fiscal</h1>
        <p className="mt-1 text-center text-sm text-suave">Entre com seu e-mail e senha.</p>
        {/* useSearchParams (destino depois do login) só existe na requisição. */}
        <Suspense>
          <FormLogin />
        </Suspense>
      </div>
    </div>
  );
}
