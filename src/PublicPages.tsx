// Load fictional records only when visiting the demo or opening a catalogue example.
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
      "Installez Peritumia pour gérer vos dossiers, préparer des actes et suivre vos honoraires. Choisissez vos services de recherche juridique et d’IA.",
    render: () => <Landing />,
  },
  {
    path: "/fonctionnalites",
    title: "Fonctionnalités | Peritumia",
    description:
      "Essayez chaque fonctionnalité de Peritumia sur un cas fictif, de la recherche juridique à la rédaction d’actes et au suivi du cabinet.",
    render: () => <Features />,
  },
  {
    path: "/demo",
    title: "Cabinet de démonstration | Peritumia",
    description:
      "Essayez onze parcours du Cabinet des Alizés sans compte, du questionnaire client à la négociation d’une clause et au suivi des règlements. Dossiers fictifs.",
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
