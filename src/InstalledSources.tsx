export default function InstalledSources() {
  if (import.meta.env.MODE !== "production") return null;
  return (
    <p className="field-help">
      <a href="/peritumia-sources.zip" download>
        Sources de cette installation (ZIP)
      </a>
      {" · "}
      <a href="/licence" target="_blank" rel="noreferrer">
        Licence et notices
      </a>
    </p>
  );
}
