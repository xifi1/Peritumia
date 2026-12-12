import { expect, type Page } from "@playwright/test";
import type { MatterSection } from "../../src/MatterWorkspace";

export async function openMatterSection(page: Page, section: MatterSection) {
  const bar = page.getByRole("navigation", { name: "Dans ce dossier" });
  await expect(bar).toBeVisible();
  const button = bar.locator('button[data-section="' + section + '"]:visible');
  if (!(await button.count())) {
    await bar
      .getByRole("button", { name: "Toutes les rubriques du dossier" })
      .click();
    await page
      .getByRole("dialog", { name: "Rubriques du dossier" })
      .locator('button[data-section="' + section + '"]')
      .click();
  } else await button.click();
  await expect(
    page.locator('[data-current-section="' + section + '"]'),
  ).toBeVisible();
}
