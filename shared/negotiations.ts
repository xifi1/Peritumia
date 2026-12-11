export const negotiationStatuses = {
  open: "À négocier",
  client: "En attente du client",
  agreed: "Accord obtenu",
  withdrawn: "Point retiré",
} as const;

export type NegotiationContent = {
  clause: string;
  request: string;
  response: string;
  mandate: string;
  decision: string;
  status: keyof typeof negotiationStatuses;
  versionId: string;
  referenceId: string;
  excerpt: string;
};

export type NegotiationPoint = NegotiationContent & {
  id: string;
  revision: number;
  updatedAt: string;
};

export type NegotiationSelection = Pick<NegotiationPoint, "id" | "revision">;

export function negotiationExcerpt(removed: string[], added: string[]) {
  // Keep space for each side even when one version contains a very long clause.
  const excerpt = (label: string, paragraphs: string[]) => {
    if (!paragraphs.length) return "";
    const text = paragraphs.join("\n");
    const limit = removed.length && added.length ? 1950 : 3900;
    return (
      label +
      " — " +
      (text.length > limit ? text.slice(0, limit) + " […]" : text)
    );
  };
  return [excerpt("Avant", removed), excerpt("Après", added)]
    .filter(Boolean)
    .join("\n");
}

// Only these fields enter the external document and its preview.
export function shareableNegotiation(point: NegotiationContent) {
  return [
    point.clause,
    ...(point.request ? [`Demande reçue — ${point.request}`] : []),
    ...(point.response ? [`Réponse proposée — ${point.response}`] : []),
  ].join("\n");
}
