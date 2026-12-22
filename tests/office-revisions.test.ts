import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const plugin = readFileSync(
  new URL("../server/office-plugin.js", import.meta.url),
  "utf8",
);

// Run the production bridge against controlled Word return values, including
// cases which are difficult to force through the editor's canvas.
function command(doc: object, command: string, occurrence?: object) {
  let receive!: (event: unknown) => void;
  let result: unknown;
  const top = {
    postMessage: (data: { value: unknown }) => {
      result = data.value;
    },
  };
  const Asc = {
    scope: {},
    plugin: {
      callCommand(
        fn: () => unknown,
        _close: boolean,
        _recalc: boolean,
        reply: (value: unknown) => void,
      ) {
        reply(fn());
      },
    },
  };
  const origin = "http://localhost";
  const window = {
    top,
    Asc,
    location: { origin },
    addEventListener(_type: string, callback: typeof receive) {
      receive = callback;
    },
  };
  runInNewContext(plugin, {
    document: { body: { dataset: { channel: "test" } } },
    window,
    Asc,
    Api: { GetDocument: () => doc },
  });
  receive({
    source: top,
    origin,
    data: { id: "call", channel: "test", command, occurrence },
  });
  return structuredClone(result);
}

const element = { GetInternalId: () => "paragraphe" };
const remove = { Type: "TextRem", ReviewedElement: element };
const add = { Type: "TextAdd", ReviewedElement: element };
const run = (reviewType: string, text: string) => ({
  type: "run",
  reviewType,
  content: [text],
});
const runs = [
  run("common", "730 € · "),
  run("remove", "730 €"),
  run("add", "940 €"),
];
function documentWith(content: object[], edits: object[] = [remove, add]) {
  const p = {
    ...element,
    GetText: () => "730 € · 730 €940 €\r\n",
    ToJSON: () => JSON.stringify({ content }),
  };
  return {
    GetAllParagraphs: () => [p],
    GetReviewReport: () => ({ auteur: edits }),
  };
}

test("Word ne retire que le texte supprimé même si la même somme figure ailleurs", () => {
  assert.deepEqual(command(documentWith(runs), "revisionSnapshot"), [
    { index: 0, key: "paragraphe", text: "730 € · 940 €", tracked: true },
  ]);
});

test("Word bloque le texte si les révisions sont complexes, incomplètes ou introuvables", () => {
  for (const doc of [
    documentWith([{ type: "hyperlink" }, ...runs]),
    documentWith(runs.slice(0, 2)),
    documentWith([run("common", "730 € · 730 €"), run("add", "940 €")]),
    documentWith(runs, [{ Type: "RowsRem" }]),
    documentWith(runs, [
      { Type: "TextRem", ReviewedElement: { GetInternalId: () => "absent" } },
    ]),
    { ...documentWith(runs), GetReviewReport: undefined },
  ])
    assert.deepEqual(command(doc, "revisionSnapshot"), {
      reviewRequired: true,
    });
});

test("Une sélection saine reste lisible quand un autre paragraphe est en révision", () => {
  const doc = documentWith(runs);
  const read = (key: string) =>
    command(
      {
        ...doc,
        GetRangeBySelect: () => ({
          GetText: () => "Texte choisi",
          GetAllParagraphs: () => [{ GetInternalId: () => key }],
        }),
      },
      "read",
    );
  assert.deepEqual(read("autre"), { selection: "Texte choisi", text: "" });
  assert.deepEqual(read("paragraphe"), { reviewRequired: true });
});

test("Word ne devine jamais la cible après un décalage sur une occurrence répétée", () => {
  const text = "Bleu puis Bleu";
  const p = {
    ...element,
    GetText: () => text,
    GetRange: () => ({ GetText: () => "Ble" }),
  };
  const doc = { GetAllParagraphs: () => [p] };
  const edit = {
    index: 0,
    key: "paragraphe",
    text,
    offset: 10,
    before: "Bleu",
    after: "Vert",
    track: false,
  };
  assert.equal(command(doc, "replacePassage", edit), false);
  assert.equal(
    command(doc, "replacePassage", { ...edit, key: "autre" }),
    "changed",
  );
});
