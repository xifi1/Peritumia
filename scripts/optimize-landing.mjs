// Encode responsive derivatives only; the original composition is unchanged.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";
for (const name of [
  "architecture",
  "workspace",
  "research",
  "templates",
  "questionnaire",
  "agents",
  "prebilling",
  "analysis",
]) {
  const image = await loadImage(`public/landing/${name}.jpg`);
  for (const width of [720, image.width]) {
    const canvas = createCanvas(
      width,
      Math.round((image.height * width) / image.width),
    );
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const suffix = width === image.width ? "" : `-${width}`;
    await writeFile(
      `public/landing/${name}${suffix}.webp`,
      await canvas.encode("webp", 80),
    );
  }
}
