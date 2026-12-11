export type ExhibitNumber = {
  number?: number;
  opponentNumber?: number | null;
  name: string;
  label?: string;
};

export type ExhibitOccurrence = {
  paragraph: string;
  paragraphIndex: number;
  offset: number;
  reference: string;
};

export type ExhibitFinding = {
  side: "cabinet" | "adverse";
  number: number;
  manualRangeEnd?: number;
  names: string[];
  occurrences: ExhibitOccurrence[];
};

// An unqualified reference belongs to the cabinet. An adverse reference must
// name that party, since the two registers may use the same exhibit number.
export function checkExhibits(
  text: string,
  register: ExhibitNumber[],
): ExhibitFinding[] {
  const findings = new Map<string, ExhibitFinding>();
  const party = String.raw`(?:adverses?|(?:de\s+la\s+)?partie\s+adverse|de\s+l[’']adversaire|du\s+cabinet)`;
  const marker = String.raw`(?:n(?:[°ºo]s?|uméros?)\.?\s*)?`;
  const first = new RegExp(
    String.raw`\bpi[èe]ces?\s*(?:\(\s*)?(${party})?\s*[:\-]?\s*${marker}(\d{1,6})(?![\d\p{L}])`,
    "giu",
  );
  const continuation = new RegExp(
    String.raw`^\s*(,|et|à|[-–])\s*${marker}(\d{1,6})(?![\d\p{L}])`,
    "iu",
  );
  const trailing = new RegExp(String.raw`^\s*\(?(${party})\b`, "iu");
  text.split(/\r\n|[\r\n]/).forEach((paragraph, paragraphIndex) => {
    first.lastIndex = 0;
    for (
      let match = first.exec(paragraph);
      match;
      match = first.exec(paragraph)
    ) {
      let end = first.lastIndex;
      let previous = Number(match[2]);
      const numbers = [previous];
      const manualRanges: [number, number][] = [];
      for (
        let next = continuation.exec(paragraph.slice(end));
        next;
        next = continuation.exec(paragraph.slice(end))
      ) {
        const value = Number(next[2]);
        if (["à", "-", "–"].includes(next[1])) {
          if (value > previous && value - previous <= 150)
            for (let n = previous + 1; n < value; n++) numbers.push(n);
          else if (value !== previous) manualRanges.push([previous, value]);
        }
        numbers.push(value);
        previous = value;
        end += next[0].length;
      }
      const suffix = trailing.exec(paragraph.slice(end));
      if (suffix) end += suffix[0].length;
      const side = /advers/i.test(match[1] || suffix?.[1] || "")
        ? "adverse"
        : "cabinet";
      const occurrence = {
        paragraph,
        paragraphIndex,
        offset: match.index,
        reference: paragraph.slice(match.index, end),
      };
      for (const [number, manualRangeEnd] of manualRanges) {
        const key = side + "-" + number + "-" + manualRangeEnd;
        const finding = findings.get(key) || {
          side,
          number,
          manualRangeEnd,
          names: [],
          occurrences: [],
        };
        finding.occurrences.push(occurrence);
        findings.set(key, finding);
      }
      for (const number of new Set(numbers)) {
        const key = side + "-" + number;
        const finding = findings.get(key) || {
          side,
          number,
          names: register
            .filter((p) =>
              side === "adverse"
                ? p.opponentNumber === number
                : !p.opponentNumber && p.number === number,
            )
            .map((p) => p.label || p.name),
          occurrences: [],
        };
        finding.occurrences.push(occurrence);
        findings.set(key, finding);
      }
      first.lastIndex = end;
    }
  });
  return [...findings.values()];
}

export type MessageFile = {
  path: string;
  name: string;
  size: number;
  hash: string;
  body: boolean;
  pieceId?: string;
  number?: number;
  possibleDuplicate?: boolean;
  duplicatePath?: string;
};

export type EmailDetails = {
  fileName: string;
  sender: string;
  recipients: string;
  date: string;
  excerpt: string;
};

export type BarreauMessage = {
  email?: EmailDetails;
  id: string;
  name: string;
  files: MessageFile[];
};
