export type Term = { id: string; name: string; plain: string | null; parents: string[]; df: number };
export type Sign = { id: string; name: string; plain: string | null };

/** The signs of the Human Phenotype Ontology that matter here, and how rare each is among the published children. */
export const vocabulary = (version: string, children: number, terms: readonly Term[]) => {
  const byId = new Map(terms.map(term => [term.id, term])), above = new Map<string, ReadonlySet<string>>();
  const term = (id: string): Term => {
    const found = byId.get(id);
    if (!found) throw new Error("A sign that is not in the reference data");
    return found;
  };
  /** A sign and everything it belongs to. A sign belongs to itself. */
  const groupsOf = (id: string): ReadonlySet<string> => {
    let groups = above.get(id);
    if (!groups) above.set(id, groups = new Set([id, ...term(id).parents.flatMap(parent => [...groupsOf(parent)])]));
    return groups;
  };
  const weights = new Map(terms.map(({ id, df }) => [id, Math.log((children + 1) / (df + 1))]));
  return {
    version, children, groupsOf,
    has: (id: string): boolean => byId.has(id),
    /** how many of the published children have this sign, or a narrower one */
    seenIn: (id: string): number => term(id).df,
    weight: (id: string): number => weights.get(id)!,
    sign: (id: string): Sign => { const { name, plain } = term(id); return { id, name, plain }; },
  };
};
export type Vocabulary = ReturnType<typeof vocabulary>;
