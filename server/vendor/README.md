# Office plugin bootstrap

`office-plugins.js` is the unmodified, compatible plugin bootstrap from
https://raw.githubusercontent.com/ONLYOFFICE/onlyoffice.github.io/master/sdkjs-plugins/v1/plugins.js
(retrieved 2026-09-29). The copyright and AGPL notice are retained in the file.
It loads the plugin API supplied by the self-hosted Euro-Office editor at runtime.
It is served locally, so opening a document does not contact a third-party CDN.

The scoped plugin iframe requires `unsafe-eval` for this bootstrap protocol;
that permission does not apply to the Peritumia application page.
