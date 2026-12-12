export const stampPositions = [
  "Haut à droite",
  "Haut à gauche",
  "Bas à droite",
  "Bas à gauche",
] as const;
export type Stamp = {
  office: string;
  position: (typeof stampPositions)[number];
  opacity: number;
  allPages: boolean;
};
