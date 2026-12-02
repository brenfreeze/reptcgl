// Card image lookup contract shared by the server resolver, the API route and the client hook.

export type CardCategory = "Pokemon" | "Trainer" | "Energy";
export type TrainerType = "Supporter" | "Item" | "Tool" | "Stadium";

export interface CardAttack {
  name: string;
  effect: string;
}

export interface CardImage {
  /** TCGdex card id of the chosen printing, e.g. "sv03.5-006". */
  id: string;
  /** 245×337 webp on assets.tcgdex.net, for tiles and thumbnails. */
  low: string;
  /** 600×825 webp, for the hover / long-press preview. */
  high: string;
  category: CardCategory | null;
  /** Trainer subtype (null for Pokémon/Energy or when TCGdex doesn't say). */
  trainerType?: TrainerType | null;
  /** The printing's attacks that have effect text (used for "during … next turn" effects). */
  attacks?: CardAttack[];
  /** Where the image comes from (credited in the preview). */
  source: "tcgdex" | "limitless";
}

/** name → image, or null when no printing with an image was found. Missing key = not resolved yet. */
export type CardImageMap = Record<string, CardImage | null>;
