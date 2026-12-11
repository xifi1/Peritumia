import { test, expect } from "./fixtures";

test("Une conversation affiche la légende sans charger l’image à l’ouverture ni à la relecture", async ({
  page,
}) => {
  const url = "https://illustration.example.test/plan.png";
  const text = `![Plan de la salle](${url})`;
  let requests = 0;
  await page.route(url, async (route) => {
    requests++;
    await route.abort();
  });
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    state.conversations.push({
      id: "74a2e8e2-7439-451b-9ede-6763f2a4ee41",
      title: "Illustrations du dossier",
      matterId: "",
      task: "Recherche juridique",
      pieceIds: [],
      updatedAt: new Date().toISOString(),
      messages: [
        { role: "user", content: "Plan" },
        { role: "assistant", content: text },
      ],
    });
    await route.fulfill({ response, json: state });
  });
  for (let visit = 0; visit < 2; visit++) {
    await page.goto("/app");
    await page
      .getByRole("navigation", { name: "Navigation principale" })
      .hover();
    await page
      .getByRole("button", { name: "Illustrations du dossier" })
      .click();
    const answer = page.locator(".message.assistant .markdown");
    await expect(answer).toHaveText("Plan de la salle");
    await expect(answer.locator("img")).toHaveCount(0);
  }
  expect(requests).toBe(0);
});
