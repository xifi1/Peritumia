import { classifySources } from "../shared/response-review";
import type { Source } from "./types";
import { Sources } from "./components";
export default function AssistantSources({
  text,
  sources,
}: {
  text: string;
  sources: Source[];
}) {
  const { cited, other } = classifySources(text, sources);
  return (
    <>
      {cited.length > 0 && (
        <div className="assistant-sources">
          <strong>Sources citées dans la réponse</strong>
          <Sources sources={cited} />
        </div>
      )}
      {other.length > 0 && (
        <details className="assistant-sources">
          <summary>
            Autres résultats et sources jointes ({other.length})
          </summary>
          <p>
            Leur lien ou identifiant ne figure pas dans la réponse. Vérifiez
            chaque texte avant de le citer.
          </p>
          <Sources sources={other} />
        </details>
      )}
    </>
  );
}
