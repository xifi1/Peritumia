import { test } from "node:test";
import assert from "node:assert/strict";
import { requestSelection } from "../src/matterRequest";

test("La sélection initiale ne s’élargit pas à la reprise d’une demande", () => {
  const ids = ["bon", "note"];
  const initial = requestSelection({ text: "" }, ids);
  assert.deepEqual(initial, { pieces: ids, changed: false });
  const draft = {
    text: "Question",
    selection: initial.pieces,
    availableIds: ids,
  };
  assert.deepEqual(requestSelection(draft, ["autre", ...ids]), {
    pieces: ids,
    changed: true,
  });
  assert.deepEqual(requestSelection(draft, ["bon", "autre"]), {
    pieces: ["bon"],
    changed: true,
  });
  assert.deepEqual(
    requestSelection({ ...draft, selection: ["note"] }, ["note", "bon"]),
    {
      pieces: ["note"],
      changed: false,
    },
  );
  assert.deepEqual(requestSelection({ ...draft, selection: [] }, ids), {
    pieces: [],
    changed: false,
  });
});

test("La reprise d’un ancien brouillon sans sélection ne joint aucune pièce", () => {
  assert.deepEqual(requestSelection({ text: "Question" }, ["bon", "ajout"]), {
    pieces: [],
    changed: true,
  });
});
