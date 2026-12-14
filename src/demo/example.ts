// Each example shows a concrete case from at least two points of view.
export type Panel = {
  label: string;
  title: string;
  note: string;
  source?: { label: string; url: string };
} & (
  | { kind: "document"; paragraphs: string[] }
  | { kind: "fields"; rows: [string, string][] }
  | { kind: "timeline"; events: [string, string, string][] }
  | { kind: "compare"; left: [string, string]; right: [string, string] }
  | { kind: "table"; columns: string[]; rows: string[][] }
  | {
      kind: "relations";
      topic: string;
      nodes: { name: string; fact: string; proof: number; quote: string }[];
    }
  | { kind: "stamp"; position: "top" | "bottom" }
  | { kind: "clause"; template: string; fields: [string, string][] }
  | {
      kind: "choice";
      question: string;
      options: [label: string, result: string][];
    }
);
export type Example = {
  context: string;
  panels: [Panel, Panel, ...Panel[]];
  link?: { label: string; href: string };
};
