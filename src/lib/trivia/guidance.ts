// Dialed-in default AI guidance per category — a good starting comment so the
// first Generate comes out well. The host can edit it per category. Plain TS so
// the client (pre-fill) and server (fallback) both use it. Keyed by lowercased
// category name.

export const DEFAULT_GUIDANCE: Record<string, string> = {
  bible:
    "Mix Old and New Testament — don't make it all about Jesus. Cover well-known stories, people, and books (Genesis, Exodus, David, Daniel, the Gospels, Psalms). Keep it family-friendly.",
  "christmas movies":
    "Cover classic and modern holiday films — It's a Wonderful Life, A Christmas Story, Home Alone, Elf, The Grinch, National Lampoon's Christmas Vacation, The Polar Express, Frozen. Mix plot, characters, and famous lines.",
  "christmas songs":
    "Mix traditional carols (Silent Night, Jingle Bells, Deck the Halls) and popular modern hits (Mariah Carey, Wham!, Brenda Lee, Bing Crosby). Ask about lyrics, song titles, and artists.",
};

export function defaultGuidance(name: string): string {
  return DEFAULT_GUIDANCE[name.trim().toLowerCase()] ?? "";
}
