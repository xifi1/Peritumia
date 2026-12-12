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
    if (command === "revisionSnapshot") {
      window.Asc.plugin.callCommand(
        function () {
          const doc = Api.GetDocument();
          return doc.GetAllParagraphs().map(function (p, index) {
            return {
              index: index,
              key: p.GetInternalId(),
              text: p.GetText({ Numbering: false }).replace(/[\r\n]+$/, ""),
            };
          });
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
            return false;
          const range = p.GetRange(
            edit.offset,
            edit.offset + edit.before.length,
          );
          if (!range || range.GetText() !== edit.before) return false;
          const track = edit.track && !doc.IsTrackRevisions();
          try {
            if (track) doc.SetTrackRevisions(true);
            if (track && !doc.IsTrackRevisions()) return false;
            range.Select();
            const selection = doc.GetRangeBySelect();
            if (!selection || selection.GetText() !== edit.before) return false;
            return doc.EnterText(edit.after);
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
    } else if (command === "read") {
      window.Asc.plugin.executeMethod(
        "GetSelectedText",
        [
          {
            Numbering: true,
            Math: true,
            ParaSeparator: "\n",
            TableCellSeparator: "\t",
          },
        ],
        function (selection) {
          window.Asc.plugin.callCommand(
            function () {
              return Api.GetDocument().GetRange().GetText();
            },
            false,
            false,
            function (text) {
              reply({ selection: selection || "", text: text || "" });
            },
          );
        },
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
