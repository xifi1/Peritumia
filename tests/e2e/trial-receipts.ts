import { expect, type APIRequestContext, type Locator } from "@playwright/test";

const headers = { "x-peritumia-client": "local" };
export async function trialReceipts(client: APIRequestContext) {
  const me = await (await client.get("/api/auth/me", { headers })).json();
  const response = await client.post("/api/account/teams/trial", {
    headers,
    data: { confirmed: true, workspaceId: me.workspace.id },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
}

export async function verifyReceipt(dialog: Locator) {
  await dialog
    .getByLabel("Référence des instructions vérifiées")
    .fill("Courrier fictif 01");
  await dialog.getByLabel("Référence comptable de rapprochement").fill("AC-01");
}
