"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const destinations = [
  { href: "/escala", label: "Escala geral" },
  { href: "/conteudo-do-culto", label: "Conteúdo do culto" },
  { href: "/controle-escala", label: "Controle de escala" },
  { href: "/participar", label: "Participar" },
  { href: "/minha-escala", label: "Minha escala" },
];

export function SiteNav() {
  const pathname = usePathname();

  return (
    <header className="site-header">
      <nav className="site-nav" aria-label="Menu principal">
        <Link href="/" className="site-brand" aria-current={pathname === "/" ? "page" : undefined}>
          <span className="brand-logo"><img src="/logo-demo.svg" width="663" height="247"
            alt="Igreja Exemplo — início da multimídia" /></span>
        </Link>
        <div className="site-links">
          {destinations.map(({ href, label }) => (
            <Link key={href} href={href}
              aria-current={pathname === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
          <Link href="/#tutorial">Tutorial</Link>
          <Link href="/admin" className="nav-admin" aria-current={pathname === "/admin" ? "page" : undefined}>Administração</Link>
        </div>
      </nav>
    </header>
  );
}
