import { readFileSync } from "node:fs";

// Keep the verified upstream source intact. Adapt only the copy served to
// the plugin. A page restored from the navigation cache still needs messages.
const upstream = readFileSync(
  new URL("./vendor/office-plugins.js", import.meta.url),
  "utf8",
);
const handler = "window.onunload = function() {";
if (upstream.split(handler).length !== 2)
  throw new Error("Vérifiez la gestion de fermeture du SDK Euro-Office.");
export const officePluginSdk = upstream.replace(
  handler,
  `// Peritumia 2026-12-24: retain the message listener on a cached page.
	window.onpagehide = function(event) {
		if (event.persisted) return;`,
);
