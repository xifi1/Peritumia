import { expect, type Locator } from "@playwright/test";

export async function expectDialogInset(content: Locator) {
  await expect(content).toBeVisible();
  const { inset, overflow } = await content.evaluate((element) => {
    const dialog = element.closest("dialog")!;
    const bounds = dialog.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return {
      inset: Math.min(box.left - bounds.left, bounds.right - box.right),
      overflow: dialog.scrollWidth - dialog.clientWidth,
    };
  });
  expect(inset).toBeGreaterThanOrEqual(12);
  expect(overflow).toBeLessThanOrEqual(1);
}
