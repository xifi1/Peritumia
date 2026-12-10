import type { Fact } from "./matter-notes";

export type RequestedPiece = {
  id: string;
  revision: number;
  label: string;
  provider: string;
  received: boolean;
  pieceId: string | null;
};

export type ClientFact = Pick<Fact, "text" | "date" | "status"> & {
  id: string;
  revision: number;
};

export type FollowupData = { requests: RequestedPiece[]; facts: ClientFact[] };

export type ClientLetter = {
  kind: "update" | "reminder";
  recipient: string;
  facts: { id: string; revision: number }[];
  requests: { id: string; revision: number }[];
  actions: string;
  next: string;
  expectedAction: string;
};

export function clientLetterText(
  reference: string,
  input: ClientLetter,
  facts: ClientFact[],
  requests: RequestedPiece[],
) {
  const title = input.kind === "update" ? "Point d’étape" : "Pièces attendues";
  const blocks = [
    `Objet : ${title} — ${reference}`,
    `À l’attention de ${input.recipient}`,
    "Bonjour,",
  ];
  if (input.kind === "update") {
    const events = facts.map((f) =>
      [
        f.date
          ? new Intl.DateTimeFormat("fr-FR", {
              dateStyle: "long",
              timeZone: "UTC",
            }).format(new Date(f.date))
          : "",
        f.status === "Établi" ? "" : `Fait ${f.status.toLocaleLowerCase("fr")}`,
        f.text,
      ]
        .filter(Boolean)
        .join(" — "),
    );
    if (events.length)
      blocks.push(
        "Éléments du dossier\n" + events.map((e) => "• " + e).join("\n"),
      );
    if (input.actions) blocks.push("Démarches accomplies\n" + input.actions);
    if (input.next) blocks.push("Prochaine étape confirmée\n" + input.next);
  }
  if (requests.length)
    blocks.push(
      "Merci de nous transmettre les justificatifs suivants :\n" +
        requests.map((r) => "• " + r.label).join("\n"),
    );
  if (input.expectedAction) blocks.push(input.expectedAction);
  blocks.push("Bien cordialement,");
  return blocks.join("\n\n");
}
