/* Peritumia's background plugin uses Euro-Office's public plugin API. */
(function () {
  const channel = document.body.dataset.channel;
  const origin = window.location.origin;
  const send = (data) => window.top.postMessage({ channel, ...data }, origin);
  window.Asc.plugin.init = function () {
    send({ type: "ready" });
  };
  window.addEventListener("message", function (event) {
    if (
      event.source !== window.top ||
      event.origin !== origin ||
      event.data?.channel !== channel
    )
      return;
    const { id, command, html } = event.data;
    if (typeof id !== "string") return;
    const reply = (value) => send({ type: "result", id, value });
    if (command === "revisionSnapshot" || command === "read") {
      window.Asc.scope.readContext = command === "read";
      window.Asc.plugin.callCommand(
        function () {
          const doc = Api.GetDocument();
          const blocked = { reviewRequired: true };
          // GetText includes both removed and inserted runs. Inspect the live
          // report, even when tracking has since been switched off.
          try {
            const report = doc.GetReviewReport();
            const changed = new Map();
            for (const author of Object.keys(report)) {
              const changes = report[author];
              if (typeof changes === "function") continue;
              for (const change of changes) {
                if (change.Type === "TextPr" || change.Type === "ParaPr")
                  continue;
                if (change.Type !== "TextAdd" && change.Type !== "TextRem")
                  return blocked;
                const key = change.ReviewedElement.GetInternalId();
                if (!key) return blocked;
                if (!changed.has(key)) changed.set(key, new Set());
                changed
                  .get(key)
                  .add(change.Type === "TextAdd" ? "add" : "remove");
              }
            }
            if (Asc.scope.readContext) {
              const range = doc.GetRangeBySelect();
              const selection = range
                ? range.GetText({ ParaSeparator: "\n" })
                : "";
              if (typeof selection !== "string") return blocked;
              if (changed.size) {
                // A flat range cannot locate deletions reliably. Only a
                // selection entirely outside the changes can be read as is.
                const selected = selection && range.GetAllParagraphs();
                if (
                  !selected ||
                  !selected.length ||
                  selected.some(function (p) {
                    return changed.has(p.GetInternalId());
                  })
                )
                  return blocked;
              }
              return {
                selection,
                text: selection ? "" : doc.GetRange().GetText(),
              };
            }
            const rows = [];
            for (const p of doc.GetAllParagraphs()) {
              const key = p.GetInternalId();
              const text = p
                .GetText({ Numbering: false })
                .replace(/[\r\n]+$/, "");
              const row = { index: rows.length, key, text };
              const expected = changed.get(key);
              if (expected) {
                // Only project plain text when all runs account for the exact
                // Word text. Never remove a substring by value (duplicates).
                const runs = JSON.parse(p.ToJSON()).content;
                let raw = "",
                  current = "";
                const seen = new Set();
                for (const run of runs) {
                  if (
                    (run.type !== "run" && run.type !== "endRun") ||
                    !["common", "add", "remove"].includes(run.reviewType) ||
                    !run.content.every(function (s) {
                      return typeof s === "string";
                    })
                  )
                    return blocked;
                  const part = run.content.join("");
                  raw += part;
                  if (run.reviewType !== "remove") current += part;
                  if (run.reviewType !== "common") seen.add(run.reviewType);
                }
                if (raw !== text || expected.size !== seen.size) return blocked;
                for (const type of expected)
                  if (!seen.has(type)) return blocked;
                changed.delete(key);
                row.text = current;
                row.tracked = true;
              }
              rows.push(row);
            }
            return changed.size ? blocked : rows;
          } catch {
            return blocked;
          }
        },
        false,
        false,
        reply,
      );
    } else if (command === "replacePassage") {
      const edit = event.data.occurrence;
      if (
        !edit ||
        typeof edit.text !== "string" ||
        typeof edit.before !== "string" ||
        !edit.before.trim() ||
        !Number.isInteger(edit.index) ||
        !Number.isInteger(edit.offset) ||
        !edit.key ||
        edit.offset < 0 ||
        !edit.text.startsWith(edit.before, edit.offset) ||
        typeof edit.after !== "string" ||
        !edit.after.trim() ||
        edit.after.length > 8000 ||
        /[\r\n\t]/.test(edit.after)
      )
        return reply(false);
      window.Asc.scope.passage = edit;
      window.Asc.plugin.callCommand(
        function () {
          const edit = Asc.scope.passage;
          const doc = Api.GetDocument();
          const p = doc.GetAllParagraphs()[edit.index];
          // Check both the stable paragraph identity and the precise range.
          // A duplicated paragraph can never redirect a pending replacement.
          if (
            !p ||
            p.GetInternalId() !== edit.key ||
            p.GetText({ Numbering: false }).replace(/[\r\n]+$/, "") !==
              edit.text
          )
            return "changed";
          let range = p.GetRange(edit.offset, edit.offset + edit.before.length);
          if (!range || range.GetText() !== edit.before) {
            // Pasting can leave empty runs. Word counts run boundaries in
            // GetRange offsets even though GetText omits them. Never search
            // another paragraph or guess which duplicate was intended.
            if (
              edit.text.indexOf(edit.before) !== edit.offset ||
              edit.text.lastIndexOf(edit.before) !== edit.offset
            )
              return false;
            const matches = p.Search(edit.before, true);
            if (!matches || matches.length !== 1) return false;
            range = matches[0];
            if (range.GetText() !== edit.before) return false;
          }
          const track = edit.track && !doc.IsTrackRevisions();
          try {
            if (track) doc.SetTrackRevisions(true);
            if (track && !doc.IsTrackRevisions()) return false;
            // The new runs must be created with tracking already active.
            // Otherwise Word only records the removal, not the new text.
            // Use an inline paste to avoid EnterText's smart punctuation.
            const literal = Api.CreateParagraph();
            literal.AddText(edit.after);
            if (
              literal.GetText({ Numbering: false }).replace(/[\r\n]+$/, "") !==
              edit.after
            )
              return false;
            range.Select();
            const selection = doc.GetRangeBySelect();
            if (!selection || selection.GetText() !== edit.before) return false;
            const selected = selection.GetAllParagraphs();
            if (
              !selected ||
              selected.length !== 1 ||
              selected[0].GetInternalId() !== edit.key
            )
              return false;
            return doc.InsertContent([literal], true, { KeepTextOnly: true });
          } finally {
            if (track) doc.SetTrackRevisions(false);
          }
        },
        false,
        true,
        reply,
      );
    } else if (command === "commentCount") {
      window.Asc.plugin.callCommand(
        function () {
          const doc = Api.GetDocument();
          return typeof doc.GetAllComments === "function"
            ? doc.GetAllComments().length
            : null;
        },
        false,
        false,
        reply,
      );
    } else if (command === "exhibitText") {
      window.Asc.plugin.callCommand(
        function () {
          return Api.GetDocument()
            .GetAllParagraphs()
            .map(function (p) {
              return p
                .GetText()
                .replace(/[\r\n]+$/, "")
                .replace(/[\r\n]/g, " ");
            })
            .join("\n");
        },
        false,
        false,
        reply,
      );
    } else if (command === "locateExhibit") {
      const o = event.data.occurrence;
      if (
        !o ||
        !Number.isInteger(o.paragraphIndex) ||
        !Number.isInteger(o.offset) ||
        typeof o.reference !== "string" ||
        typeof o.paragraph !== "string"
      )
        return reply(false);
      window.Asc.scope.exhibit = o;
      window.Asc.plugin.callCommand(
        function () {
          const o = Asc.scope.exhibit;
          const paragraph =
            Api.GetDocument().GetAllParagraphs()[o.paragraphIndex];
          if (
            !paragraph ||
            paragraph
              .GetText()
              .replace(/[\r\n]/g, " ")
              .trimEnd() !== o.paragraph.trimEnd()
          )
            return false;
          const range = paragraph.GetRange(
            o.offset,
            o.offset + o.reference.length,
          );
          if (!range || range.GetText() !== o.reference) return false;
          range.Select();
          return true;
        },
        false,
        false,
        reply,
      );
    } else if (command === "clauseSelection") {
      window.Asc.plugin.executeMethod(
        "GetSelectedText",
        [{ ParaSeparator: "\n", TableCellSeparator: "\t" }],
        reply,
      );
    } else if (command === "documentClauses") {
      window.Asc.plugin.callCommand(
        function () {
          return Api.GetDocument()
            .GetAllContentControls()
            .flatMap(function (control) {
              const tag = control.GetTag();
              if (
                !tag ||
                !tag.startsWith("pt-clause:") ||
                control.GetClassType() !== "blockLvlSdt"
              )
                return [];
              return [
                {
                  tag,
                  controlId: String(control.GetInternalId()),
                  text: control
                    .GetContent()
                    .GetAllParagraphs()
                    .map(function (p) {
                      return p.GetText();
                    })
                    .join("\n"),
                },
              ];
            });
        },
        false,
        false,
        reply,
      );
    } else if (command === "insertClause") {
      const data = event.data.clause;
      if (
        !data ||
        !/^pt-clause:[a-f0-9-]{36}:\d+$/.test(data.tag) ||
        typeof data.text !== "string" ||
        !data.text.trim() ||
        data.text.length > 100000
      )
        return reply(false);
      window.Asc.scope.clause = data;
      window.Asc.plugin.callCommand(
        function () {
          const input = Asc.scope.clause;
          const doc = Api.GetDocument();
          let control;
          if (input.previous) {
            control = doc.GetAllContentControls().find(function (item) {
              return String(item.GetInternalId()) === input.previous.controlId;
            });
            if (
              !control ||
              control.GetTag() !== input.previous.tag ||
              control.GetClassType() !== "blockLvlSdt"
            )
              return false;
            const previousText = control
              .GetContent()
              .GetAllParagraphs()
              .map(function (p) {
                return p.GetText();
              })
              .join("\n");
            if (previousText !== input.previous.text) return false;
          } else {
            const selection = doc.GetRangeBySelect();
            if (
              selection &&
              selection.GetStartPos() !== selection.GetEndPos() &&
              !selection.MoveCursorToPos(selection.GetEndPos())
            )
              return false;
            control = Api.CreateBlockLvlSdt();
          }
          const content = control.GetContent();
          content.RemoveAllElements();
          input.text.split(/\r?\n/).forEach(function (line, i) {
            const paragraph =
              i === 0 ? content.GetElement(0) : Api.CreateParagraph();
            paragraph.AddText(line);
            if (i > 0) content.Push(paragraph);
          });
          control.SetTag(input.tag);
          control.SetAlias(input.title);
          if (!input.previous) return doc.InsertContent([control]) !== false;
          return true;
        },
        false,
        true,
        reply,
      );
    } else if (
      command === "append" &&
      typeof html === "string" &&
      html.length < 1000000
    ) {
      window.Asc.plugin.callCommand(
        function () {
          const doc = Api.GetDocument();
          doc.Push(Api.CreateParagraph());
          doc.MoveCursorToEnd();
        },
        false,
        true,
        function () {
          window.Asc.plugin.executeMethod("PasteHtml", [html], function () {
            reply(true);
          });
        },
      );
    }
  });
})();
