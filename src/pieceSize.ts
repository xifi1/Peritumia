export function formatPieceSize(size: number) {
  if (size < 1024) return size + (size > 1 ? " octets" : " octet");
  const megabytes = size >= 1024 * 1024;
  const value = size / (megabytes ? 1024 * 1024 : 1024);
  return (
    value.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) +
    (megabytes ? " Mo" : " Ko")
  );
}
