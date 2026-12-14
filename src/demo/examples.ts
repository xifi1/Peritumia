import type { Feature } from "../featureCatalog";
import type { Example } from "./example";
import { cases } from "./cases";
import { cabinet } from "./cabinet";
import { drafting } from "./drafting";
import { research } from "./research";
import { operations } from "./operations";

export const examples: Record<Feature["id"], Example> = {
  ...cases,
  ...cabinet,
  ...research,
  ...drafting,
  ...operations,
};
