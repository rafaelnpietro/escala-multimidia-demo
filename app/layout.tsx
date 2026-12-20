import type { Metadata } from "next";
import { SiteNav } from "./site-nav";
import { DemoBar } from "./demo-bar";
import { Archivo, Atkinson_Hyperlegible } from "next/font/google";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Escala da Multimídia", template: "%s · Escala da Multimídia" },
  description: "Escala dos cultos de domingo e disponibilidade dos voluntários.",
};
// Archivo (larga) para datas e títulos; Atkinson Hyperlegible para leitura fácil no celular.
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-display", display: "swap" });
const body = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-body", display: "swap" });
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR" className={display.variable + " " + body.variable}><body>
    <DemoBar />
    <SiteNav />
    <main id="main-content">{children}</main>
  </body></html>;
}
