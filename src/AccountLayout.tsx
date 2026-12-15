import InstalledSources from "./InstalledSources";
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
          <details className="account-privacy">
            <summary>Données de connexion et droits</summary>
            <p>
              Cette installation utilise votre identité, votre adresse e-mail et
              un cookie de session pour gérer l’accès. Les opérations de
              sécurité sont journalisées. Selon la configuration, des messages
              de vérification ou de récupération passent par le service de
              messagerie choisi par l’exploitant.
            </p>
            <p>
              Avant de créer un compte, demandez à l’exploitant sa notice
              précisant les finalités, bases légales, destinataires, durées et
              modalités d’exercice de vos droits. Adressez-lui vos demandes
              concernant votre compte ou un dossier.
            </p>
          </details>
        </div>
        <div className="auth-card">
          {children}
          <InstalledSources />
        </div>
      </section>
    </main>
  );
}
