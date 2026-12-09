import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";

import { BarraLateral } from "@/components/barra-lateral";
import { BotaoConfiguracoes } from "@/components/botao-configuracoes";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Painel BMN", template: "%s · Painel BMN" },
  description: "Certidões e notas fiscais dos clientes da BMN Contabilidade Estratégica.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: extensões do navegador alteram atributos do <html>
    // (ex.: style="filter: none") antes do React carregar. Vale só para este elemento.
    <html lang="pt-BR" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full font-sans">
        <div className="flex min-h-screen flex-col lg:flex-row">
          <BarraLateral
            configuracoes={
              <Suspense fallback={null}>
                <BotaoConfiguracoes />
              </Suspense>
            }
          />
          <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-10">
            <div className="mx-auto max-w-7xl">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
