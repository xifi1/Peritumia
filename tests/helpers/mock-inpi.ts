import { PDFDocument } from "pdf-lib";

const siren = "552100554";
const act = {
  id: "acte-public-1",
  siren,
  dateDepot: "2025-03-16",
  updatedAt: "2025-03-18T10:00:00+01:00",
  typeRdd: [{ typeActe: "Statuts mis à jour" }],
  deleted: false,
  confidentiality: "Public",
};
const accounts = {
  id: "bilan-public-1",
  siren,
  dateDepot: "2025-04-04",
  dateCloture: "2024-12-31",
  updatedAt: "2025-04-06T09:00:00+02:00",
  typeBilan: "C",
  deleted: false,
  confidentiality: "Public",
};
const fixtures = {
  ["/api/actes/" + act.id]: act,
  ["/api/bilans/" + accounts.id]: accounts,
};
async function document(isAct: boolean) {
  const pdf = await PDFDocument.create();
  const generatedAt = new Date("2025-04-06T11:00:00Z");
  pdf.setCreationDate(generatedAt);
  pdf.setModificationDate(generatedAt);
  const page = pdf.addPage([600, 800]);
  page.drawText(isAct ? "Statuts mis à jour" : "Comptes annuels", {
    x: 40,
    y: 700,
    size: 18,
  });
  page.drawText(
    "Document fictif pour les essais locaux du registre national des entreprises.",
    { x: 40, y: 658, size: 12 },
  );
  page.drawText("SIREN " + siren + " - Aucun effet juridique.", {
    x: 40,
    y: 620,
    size: 12,
  });
  return new Response(Buffer.from(await pdf.save()), {
    headers: { "Content-Type": "application/pdf" },
  });
}
export async function mockInpi(
  url: URL,
  init: RequestInit = {},
): Promise<Response> {
  const forbidden = () => new Response(null, { status: 403 });
  if (
    ![
      "https://registre-national-entreprises.inpi.fr",
      "https://registre-national-entreprises-pprod.inpi.fr",
    ].includes(url.origin) ||
    url.search
  )
    return forbidden();
  const token =
    "inpi-fictif-" +
    (url.hostname.includes("pprod") ? "sandbox" : "production");
  if (url.pathname === "/api/sso/login" && init.method === "POST") {
    try {
      const body = JSON.parse(String(init.body));
      if (
        body.username === "inpi@example.test" &&
        body.password === "secret-fictif-inpi"
      )
        return Response.json({ token });
    } catch {}
    return forbidden();
  }
  if (
    (init.method ?? "GET") !== "GET" ||
    new Headers(init.headers).get("authorization") !== "Bearer " + token
  )
    return forbidden();
  if (url.pathname === "/api/companies/" + siren + "/attachments") {
    return Response.json({
      actes: [
        act,
        { ...act, id: "acte-retire", deleted: true },
        { ...act, id: "acte-restreint", confidentiality: "Confidentiel" },
      ],
      bilans: [accounts],
      bilansSaisis: [{ ...accounts, id: "saisi" }],
    });
  }
  const meta = fixtures[url.pathname.replace(/\/download$/, "")];
  if (!meta) return new Response(null, { status: 404 });
  return url.pathname.endsWith("/download")
    ? document(meta.id === act.id)
    : Response.json(meta);
}
