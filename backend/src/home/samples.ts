import samples from "../../../sites/samples.json" with { type: "json" };
import type { Site } from "../platform/site.ts";
import type { TermLists } from "../platform/terms.ts";

type Sample = {
  home: string; can_ask: boolean; listed_at: string | null; source: "fictional" | "published"; pmid: string | null; signs: string[]; also_ok: string[];
  family: { first_name: string; country: string } | null; contact_terms: TermLists | null;
};

/** The children this home may speak for: made up, or from a published paper. */
export const sampleOf = (site: Site, id: string): Sample | undefined => {
  const sample = (samples as Record<string, Sample>)[id];
  return sample?.home === site.id ? sample : undefined;
};
