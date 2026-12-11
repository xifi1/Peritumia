export type RedactionArea = {
  page: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type ReviewedRedaction = {
  areas: RedactionArea[];
  sha256: string;
  recipient: string;
  kind: "client" | "successor";
};
