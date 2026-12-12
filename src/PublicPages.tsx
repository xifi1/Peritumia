// Include the styles in the initial HTML, but load fictional records only on /demo.
import "./matter-directory.css";
import "./matter-workspace.css";
import "./desk.css";
import "./demo/workspace.css";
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
    render: () => <Landing />,
  },
  {
    path: "/fonctionnalites",
    title: "Fonctionnalités | Peritumia",
    description:
      "Explorez les outils de Peritumia pour la recherche juridique, la gestion des dossiers, la comparaison de contrats et la rédaction d’actes.",
    render: () => <Features />,
  },
  {
    path: "/demo",
    title: "Cabinet de démonstration | Peritumia",
    description:
      "Explorez un cabinet fictif en lecture seule. Suivez une analyse juridique, vérifiez les pièces et la jurisprudence citées, puis consultez le projet d’acte.",
    render: async () => {
      const { default: DemoWorkspace } = await import("./demo/Workspace");
      return <DemoWorkspace />;
    },
  },
  ...Object.entries(legalPages).map(([path, page]) => ({
    path,
    title: `${page.title} | Peritumia`,
    description: page.description,
    render: () => <LegalPages page={page} path={path} />,
  })),
];
