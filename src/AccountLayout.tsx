import { ArrowLeft } from "@phosphor-icons/react";
import type { ReactNode } from "react";

export default function AccountLayout({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-screen">
      <header className="auth-masthead">
        <span className="auth-brand">Peritumia</span>
        <a href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Accueil du site
        </a>
      </header>
      <section className="auth-layout" aria-labelledby="account-access-title">
        <div className="auth-intro">
          <h1 id="account-access-title">{title}</h1>
          <p>{description}</p>
        </div>
        <div className="auth-card">{children}</div>
      </section>
    </main>
  );
}
