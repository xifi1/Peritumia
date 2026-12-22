import { PublicError } from "./public-error";

// Only these application-authored categories may reach the review. Raw MCP
// errors, arguments and response excerpts can contain private information.
export const searchFailures = {
  blockedQuery:
    "Recherche Openlegi bloquée pour protéger des données sensibles. Reformulez la demande sans coordonnées ni identifiants personnels.",
  blockedResult:
    "Peritumia a écarté un résultat Openlegi contenant des données sensibles avant sa transmission au modèle.",
  invalid:
    "Paramètres de recherche Openlegi invalides. Peritumia n’a pas envoyé la requête. Reformulez la demande.",
  rejected: "Openlegi a refusé la requête. Vérifiez les termes et les filtres.",
  denied: "Accès Openlegi refusé. Vérifiez la connexion dans les paramètres.",
  limited: "Openlegi limite le nombre de recherches. Réessayez plus tard.",
  tool: "Openlegi a signalé un échec du traitement. Essayez d’autres termes ou vérifiez les filtres.",
  removed:
    "Outil non autorisé par la connexion Openlegi actuelle. Vérifiez les outils disponibles.",
  session:
    "La session Openlegi reste indisponible après reconnexion. Réessayez dans un instant.",
  unavailable:
    "La recherche Openlegi est indisponible. Réessayez dans un instant.",
  local:
    "La recherche dans le fonds LEGI local a échoué. Vérifiez le fonds et les critères de recherche.",
};

export type SearchFailure = keyof typeof searchFailures;

export class OpenlegiError extends PublicError {
  constructor(
    readonly reason: Exclude<SearchFailure, "local">,
    status = 503,
    stage: "search" | "connect" = "search",
  ) {
    super(
      (stage === "connect" ? "Connexion Openlegi impossible. " : "") +
        searchFailures[reason],
      status,
    );
  }
}
