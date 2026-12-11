import ContractDemo from "./ContractDemo";
import Features from "./Features";
import Landing from "./Landing";
import LegalPages, { legalPages } from "./LegalPages";

// The client, the static renderer and the sitemap share this route list.
export const publicPages = [
  {
    path: "/",
    title: "Peritumia | L’IA juridique open source pour les cabinets",
    description:
      "Installez Peritumia sur votre ordinateur ou le serveur de votre cabinet pour rechercher en droit français, analyser vos pièces et rédiger des actes avec l’IA de votre choix.",
    element: <Landing />,
  },
  {
    path: "/fonctionnalites",
    title: "Fonctionnalités | Peritumia",
    description:
      "Explorez les outils de Peritumia pour la recherche juridique, la gestion des dossiers, la comparaison de contrats et la rédaction d’actes.",
    element: <Features />,
  },
  {
    path: "/demo",
    title: "Démo de comparaison de contrats | Peritumia",
    description:
      "Comparez deux versions d’un contrat fictif et examinez six changements, clause par clause, dans la démo guidée de Peritumia accessible sans compte.",
    element: <ContractDemo />,
  },
  ...Object.entries(legalPages).map(([path, page]) => ({
    path,
    title: `${page.title} | Peritumia`,
    description: page.description,
    element: <LegalPages page={page} path={path} />,
  })),
];
