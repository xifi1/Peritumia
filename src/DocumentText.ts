// A template parses entities without loading document assets or activating markup.
export function documentText(html: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const content = template.content;
  for (const element of content.querySelectorAll("script, style"))
    element.remove();
  for (const element of content.querySelectorAll("br"))
    element.replaceWith("\n");
  for (const element of content.querySelectorAll(
    "p, h1, h2, h3, h4, h5, h6, li, tr",
  ))
    element.append("\n");
  return content.textContent?.trim() || "";
}
