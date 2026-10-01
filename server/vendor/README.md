# Office plugin bootstrap

`office-plugins.js` is the unmodified, readable plugin bootstrap from
https://raw.githubusercontent.com/ONLYOFFICE/onlyoffice.github.io/c2d42ebc6ef4b454246a6c87e21630bc33440ae9/sdkjs-plugins/v1/plugins.dev.js
(retrieved 2026-10-01). It replaces the previous minified copy. The copyright,
AGPL and additional notices are retained in the file. Peritumia’s own license notice does not replace these upstream terms.
The complete AGPL text is in `third-party/licenses/AGPL-3.0.txt`, and the
distribution notice is in `THIRD_PARTY_NOTICES.md`. Its SHA-256 is checked by
`npm run licenses:check`.
It loads the plugin API supplied by the self-hosted Euro-Office editor at runtime.
It is served locally, so opening a document does not contact a third-party CDN.

The scoped plugin iframe requires `unsafe-eval` for this bootstrap protocol;
that permission does not apply to the Peritumia application page.
