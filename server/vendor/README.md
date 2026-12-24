# Office plugin bootstrap

`office-plugins.js` is the unmodified, readable plugin bootstrap from
https://raw.githubusercontent.com/ONLYOFFICE/onlyoffice.github.io/c2d42ebc6ef4b454246a6c87e21630bc33440ae9/sdkjs-plugins/v1/plugins.dev.js
(retrieved 2026-10-01). It replaces the previous minified copy. The copyright,
AGPL and additional notices are retained in the file. Peritumia’s own license notice does not replace these upstream terms.
The complete AGPL text is in `third-party/licenses/AGPL-3.0.txt`, and the
distribution notice is in `THIRD_PARTY_NOTICES.md`. Its SHA-256 is checked by
`npm run licenses:check`. The plugin loads the API supplied by the self-hosted
Euro-Office editor at runtime without contacting a third-party CDN.

On 2026-12-24 Peritumia adapted the copy served as `sdk.js` in
[`server/office-sdk.ts`](../office-sdk.ts). It removes the message listener
on a non-persisted `pagehide` instead of `unload`. The upstream file on disk
and its license header remain intact.

The scoped plugin iframe requires `unsafe-eval` for this bootstrap protocol;
that permission does not apply to the Peritumia application page.
