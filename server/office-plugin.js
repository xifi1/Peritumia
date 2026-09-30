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
    if (command === "read") {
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
