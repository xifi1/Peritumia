import { riskMessage, sensitiveValues } from "../shared/sensitive";
import { useMemo, useState } from "react";
import { Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import {
  aliasError,
  aliasToken,
  nameSubstitution,
  allowsResearch,
  providerContent,
  reviewedBlocks,
  workflowSheetText,
  requiredMaskIssue,
  type Alias,
  type PassageEdit,
  type ChatPreview,
  type ChatReview,
} from "../shared/chat-review";
import "./chat-review.css";

export default function ChatReviewDialog({
  draftMatterId,
  preview,
  destination,
  initialAliases,
  initialPassages,
  client,
  onClose,
  onConfirm,
}: {
  draftMatterId: string | null;
  preview: ChatPreview;
  destination: string;
  initialAliases: Alias[];
  initialPassages: PassageEdit[];
  client?: string;
  onClose: () => void;
  onConfirm: (review: ChatReview, clear: () => Promise<void>) => void;
}) {
  const [aliases, setAliases] = useState(() => {
    const original = preview.requiredMask;
    if (
      !original ||
      initialAliases.some(
        (a) =>
          a.original.localeCompare(original, "fr", {
            sensitivity: "accent",
          }) === 0,
      )
    )
      return initialAliases;
    const candidates = [
      "Partie A",
      "Dossier 1",
      "X01",
      "P02",
      "Y03",
      ...Array.from({ length: 51 }, (_, i) => "Réf " + i),
    ];
    const alias =
      candidates.find(
        (alias) => !aliasError([...initialAliases, { original, alias }]),
      ) ?? "Partie masquée";
    return [...initialAliases, { original, alias }];
  });
  const [original, setOriginal] = useState("");
  const [alias, setAlias] = useState("");
  const [error, setError] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>(() => {
    const previous = new Map(
      initialPassages.map((p) => [p.fingerprint, p.text]),
    );
    return Object.fromEntries(
      preview.blocks.flatMap((b) => {
        const text = b.fingerprint ? previous.get(b.fingerprint) : undefined;
        if (text === undefined) return [];
        return [[b.id, b.id === "workflow" ? workflowSheetText(text) : text]];
      }),
    );
  });
  const [research, setResearch] = useState(false);
  const [editing, setEditing] = useState("");
  const [accepted, setAccepted] = useState("");
  const draft = useInputDraft(
    draftMatterId === null ? null : "chat-review:" + preview.digest,
    draftMatterId ?? "",
    { edits, aliases, original, alias },
    (saved) => {
      setEdits(saved.edits);
      setAliases(saved.aliases);
      setOriginal(saved.original);
      setAlias(saved.alias);
      setAccepted("");
      setResearch(false);
    },
  );
  const effective = useMemo(
    () => reviewedBlocks(preview.blocks, { edits, aliases }),
    [preview.blocks, edits, aliases],
  );
  const maskIssue = useMemo(
    () => requiredMaskIssue(preview.requiredMask, effective, aliases),
    [preview.requiredMask, effective, aliases],
  );
  const findings = useMemo(() => sensitiveValues(effective), [effective]);
  const key = JSON.stringify(findings);
  const review = {
    digest: preview.digest,
    edits,
    aliases,
    research: research && !findings.length,
    sensitiveConfirmed: accepted === key,
  };
  const warning = riskMessage(findings, review.sensitiveConfirmed);
  function maskAll() {
    const next = [...aliases];
    for (const f of findings) {
      if (
        f.kind === "Clé privée" ||
        f.kind === "Secret d’accès" ||
        next.length >= 100
      )
        continue;
      const item = { original: f.value, alias: "Donnée " + (next.length + 1) };
      if (!aliasError([...next, item])) next.push(item);
    }
    setAliases(next);
    setAccepted("");
    setError("");
  }
  const suggestions = useMemo(() => {
    const content = preview.blocks
      .filter((b) => !b.fixed)
      .map((b) => b.text)
      .join("\n");
    const email = findings.filter((f) => !f.block).map((f) => f.value);
    return [
      ...new Set([
        ...(client && content.includes(client) ? [client] : []),
        ...email,
      ]),
    ].slice(0, 8);
  }, [preview.blocks, client, findings]);
  const changed =
    !!findings.length || !!aliases.length || !!Object.keys(edits).length;
  const full = providerContent(
    effective,
    allowsResearch(preview.hasTools, review),
  );
  const last = effective.at(-1)!;
  const editedEvidence =
    !!preview.fileCheck &&
    Object.keys(edits).some((key) => key.startsWith("piece-"));
  const fileNames = [
    ...new Set(
      preview.blocks.flatMap((b, i) =>
        b.fileName && effective[i].text.trim() ? [b.fileName] : [],
      ),
    ),
  ];
  const mask = nameSubstitution(aliases);
  // Put the current question first while preserving turn order in the full payload.
  const sorted = [
    last,
    ...effective.slice(0, -1).filter((b) => !b.fixed),
    ...effective.filter((b) => b.fixed),
  ];
  function setText(id: string, value: string) {
    setEdits((prev) => {
      const next = { ...prev };
      if (value === preview.blocks.find((b) => b.id === id)?.text)
        delete next[id];
      else next[id] = value;
      return next;
    });
  }
  function addAlias(source = original.trim(), replacement = alias.trim()) {
    const next = [...aliases, { original: source, alias: replacement }];
    const problem = aliasError(next);
    if (problem || next.length > 100) {
      setError(problem || "La limite est de 100 pseudonymes.");
      return;
    }
    const substitute = nameSubstitution([next[next.length - 1]]);
    if (
      !preview.blocks.some(
        (b) =>
          !b.fixed &&
          (substitute(edits[b.id] ?? b.text) !==
            (edits[b.id] ?? b.text).normalize("NFC") ||
            (b.role === "context" &&
              substitute(b.label) !== b.label.normalize("NFC"))),
      )
    ) {
      setError(
        "Aucune occurrence de ce texte dans le contenu à envoyer. Vérifiez son orthographe.",
      );
      return;
    }
    setAliases(next);
    setOriginal("");
    setAlias("");
    setError("");
  }
  return (
    <Modal title="Relire avant l’envoi à l’IA" wide workspace onClose={onClose}>
      <div className="chat-review">
        {draft.status}
        <p>
          Destinataire <strong>{destination}</strong>. Vérifiez la demande et
          les extraits retenus pour cet envoi.
        </p>
        {preview.fileCheck && (
          <p>
            <strong>{preview.fileCheck}</strong> · L’IA relève les données et
            les citations. Peritumia les compare aux extraits avant de présenter
            le résultat.
          </p>
        )}
        {editedEvidence && (
          <p role="alert">
            Ce contrôle exige des pièces intactes. Rétablissez les extraits
            modifiés ou revenez à la sélection. Vous pouvez conserver vos
            pseudonymes.
          </p>
        )}
        {effective.some((b) => b.mixedPdf && b.text.trim()) && (
          <div role="alert">
            <strong>Texte incomplet dans les extraits sélectionnés</strong>
            <ul>
              {effective
                .filter((b) => b.mixedPdf && b.text.trim())
                .map((b) => (
                  <li key={b.id}>{b.label}</li>
                ))}
            </ul>
            Seul le texte affiché sera envoyé. Pour lire les images, revenez au
            dossier et relancez l’OCR dans « Vérifier un PDF ».
          </div>
        )}
        {preview.ollamaCloud && (
          <p role="alert">
            Ce modèle Ollama porte la mention cloud. Les données peuvent être
            transmises à un service externe même si l’adresse est locale.
          </p>
        )}
        {preview.localOnly && (
          <p>
            Ce dossier exige un traitement local. Avant l’envoi, assurez-vous
            que le serveur Ollama a ses fonctions cloud désactivées et que le
            modèle et les relais réseau restent locaux.
          </p>
        )}
        {preview.requiredMask && (
          <p>
            Ce dossier impose de masquer le nom du client. Vérifiez aussi les
            variantes et les autres données sensibles.
          </p>
        )}
        {maskIssue && <p role="alert">{maskIssue}</p>}
        {findings.length > 0 && (
          <fieldset className="dlp-check">
            <legend>Vérification locale avant envoi</legend>
            <p>
              {[...new Set(findings.map((f) => f.kind))].join(" · ")}. Relisez
              aussi les informations que la détection automatique peut manquer.
            </p>
            {findings.some(
              (f) => !["Clé privée", "Secret d’accès"].includes(f.kind),
            ) && (
              <button type="button" className="secondary" onClick={maskAll}>
                Pseudonymiser les identifiants détectés
              </button>
            )}
            {!findings.some((f) => f.block) && (
              <label className="review-option">
                <input
                  type="checkbox"
                  checked={accepted === key}
                  onChange={(e) => setAccepted(e.target.checked ? key : "")}
                />
                <span>
                  Je confirme que les coordonnées restantes peuvent être
                  transmises à ce destinataire.
                </span>
              </label>
            )}
            {warning && <p role="status">{warning}</p>}
          </fieldset>
        )}
        <fieldset>
          <legend>Masquer un nom ou une coordonnée</legend>
          <div className="review-alias-inputs">
            <label>
              Texte à masquer
              <input
                maxLength={250}
                value={original}
                onChange={(e) => setOriginal(e.target.value)}
              />
            </label>
            <label>
              Pseudonyme
              <input
                maxLength={60}
                placeholder="Client A"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="secondary"
              disabled={!original.trim() || !alias.trim()}
              onClick={() => addAlias()}
            >
              Appliquer partout
            </button>
          </div>
          {suggestions
            .filter((value) => !aliases.some((a) => a.original === value))
            .map((value) => (
              <button
                key={value}
                type="button"
                className="text-button"
                onClick={() => {
                  setOriginal(value);
                  setAlias("Personne " + (aliases.length + 1));
                }}
              >
                {value}
              </button>
            ))}
          {aliases.map((a) => (
            <div key={a.original} className="review-alias">
              <span>
                {a.original} → <strong>{aliasToken(a.alias)}</strong>
              </span>
              <button
                type="button"
                className="text-button"
                disabled={
                  !!preview.requiredMask &&
                  a.original.localeCompare(preview.requiredMask, "fr", {
                    sensitivity: "accent",
                  }) === 0
                }
                aria-label={"Retirer le pseudonyme " + a.alias}
                onClick={() => setAliases(aliases.filter((item) => item !== a))}
              >
                Retirer
              </button>
            </div>
          ))}
          {(original.trim() || alias.trim()) && (
            <p className="field-help">
              Appliquez le remplacement ou videz ces deux champs pour confirmer
              l’envoi.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </fieldset>
        {!!fileNames.length && (
          <fieldset>
            <legend>Noms de fichiers dans les extraits</legend>
            <p className="field-help">
              Vérifiez aussi les initiales et noms abrégés. Le remplacement
              s’applique à toutes les occurrences du nom, sans renommer la
              pièce.
            </p>
            {fileNames.map((file, i) => {
              const label = mask(file);
              const shown = effective.some(
                (b) =>
                  b.text.trim() &&
                  (b.text.includes(label) ||
                    (b.role === "context" && b.label.includes(label))),
              );
              const hidden = aliases.some((a) => a.original === file);
              return (
                <div className="review-alias" key={file}>
                  <span>{shown ? label : "Nom retiré de l’extrait"}</span>
                  {shown && !hidden && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={
                        !!(original.trim() || alias.trim()) || file.length > 250
                      }
                      onClick={() => {
                        let number = i + 1;
                        while (
                          aliases.some((a) => a.alias === "Document " + number)
                        )
                          number++;
                        addAlias(file, "Document " + number);
                      }}
                    >
                      Masquer ce nom
                    </button>
                  )}
                </div>
              );
            })}
          </fieldset>
        )}
        {sorted.map((block) => (
          <details key={block.id} open={block.id === last.id || undefined}>
            <summary>
              {block.label}
              {!block.text.trim() && " · retiré"}
            </summary>
            <pre>{block.text || "Section retirée de cet envoi."}</pre>
            {!block.fixed && (
              <div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setEditing(editing === block.id ? "" : block.id)
                  }
                >
                  {editing === block.id
                    ? "Terminer la modification"
                    : "Modifier le passage"}
                </button>
                {block.id !== last.id && block.text && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setText(block.id, "")}
                  >
                    Retirer de l’envoi
                  </button>
                )}
                {Object.hasOwn(edits, block.id) && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      setText(
                        block.id,
                        preview.blocks.find((item) => item.id === block.id)!
                          .text,
                      )
                    }
                  >
                    Rétablir le passage initial
                  </button>
                )}
                {editing === block.id && (
                  <label>
                    Passage avant remplacement des noms
                    <textarea
                      rows={4}
                      value={
                        edits[block.id] ??
                        preview.blocks.find((item) => item.id === block.id)!
                          .text
                      }
                      onChange={(e) => setText(block.id, e.target.value)}
                    />
                  </label>
                )}
              </div>
            )}
          </details>
        ))}
        {preview.hasTools &&
          (changed ? (
            <p>
              Cette version modifiée sera envoyée sans recherche complémentaire.
            </p>
          ) : (
            <label className="review-option">
              <input
                type="checkbox"
                checked={research}
                onChange={(e) => setResearch(e.target.checked)}
              />
              <span>
                Autoriser les recherches juridiques complémentaires. Le modèle
                pourra formuler des requêtes et recevoir leurs résultats après
                ce premier envoi.
                {preview.researchOrigin && (
                  <>
                    {" "}
                    Le serveur Openlegi recevra ces requêtes à l’origine{" "}
                    <strong>{preview.researchOrigin}</strong>.
                  </>
                )}
              </span>
            </label>
          ))}
        <details>
          <summary>Voir le contenu complet du premier envoi</summary>
          <pre>{full.system}</pre>
          {full.history.map((m, i) => (
            <div key={i}>
              <strong>{m.role === "user" ? "Utilisateur" : "Assistant"}</strong>
              <pre>{m.content}</pre>
            </div>
          ))}
        </details>
        <div className="review-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Revenir sans envoyer
          </button>
          <button
            type="button"
            className="primary"
            disabled={
              editedEvidence ||
              !!maskIssue ||
              !!warning ||
              !last.text.trim() ||
              !!(original.trim() || alias.trim())
            }
            onClick={() => {
              onConfirm(review, draft.clear);
            }}
          >
            Confirmer l’envoi
          </button>
        </div>
      </div>
    </Modal>
  );
}
