import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { BarraLateral } from "@/components/barra-lateral";
import { BotaoConfiguracoes } from "@/components/botao-configuracoes";
import { CabecalhoApp } from "@/components/cabecalho-app";
import { CSS_TEMA, SCRIPT_TEMA } from "@/lib/tema";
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
      <head>
        {/* Tema claro/escuro: variáveis por modo e o modo salvo aplicado antes de pintar. */}
        <style>{CSS_TEMA}</style>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: script fixo, sem dado do usuário */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body className="min-h-full font-sans">
        <div className="flex min-h-screen flex-col">
          <CabecalhoApp
            atalhos={
              <Suspense fallback={null}>
                <BotaoConfiguracoes />
              </Suspense>
            }
          />
          <div className="flex flex-1 flex-col lg:flex-row">
            <BarraLateral />
            <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
              <div className="mx-auto max-w-[96rem]">{children}</div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}
