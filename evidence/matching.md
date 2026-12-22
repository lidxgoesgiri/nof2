# How often the matching rule is right

Written by `npm run measure`. Do not edit.

350 diseases, each described by at least two published case reports, were dealt over 6 lists.
One report asks, in at most eight plain signs. The other report of the same disease is the true match.
A registry shows a pair to its coordinator only if the child is the closest in that list, and at most one question about another disease comes as close to that child.

| Shuffle | Who asks | Questions | True pairs shown | Wrong pairs per question, all 6 registries together | Wrong pairs for each right one |
|---|---|---|---|---|---|
| 11 | first and second papers | 700 | 35% | 1.11 | 22 |
| 977 | first and second papers | 700 | 37% | 1.08 | 21 |
| 90001 | first and second papers | 700 | 34% | 1.09 | 23 |
| 11 | third papers | 149 | 33% | 1.10 | 23 |
| 977 | third papers | 149 | 31% | 1.00 | 22 |
| 90001 | third papers | 149 | 38% | 1.06 | 20 |

- The last column assumes that 15% of the askers have a match in one of the lists. That is an assumption, not a measurement. It is the share of submitted genes that led to a collaboration in [two years of Care4Rare Canada](https://pubmed.ncbi.nlm.nih.gov/34906465/).
- The third papers played no part in choosing this rule.
- About two of three true pairs are missed on the first question. That is why the product never tells a family that nobody matches.
- Most pairs that are shown are wrong. That is why a coordinator decides, and why no family hears about a pair before that.

Sources: Human Phenotype Ontology 2026-12-09; phenopacket-store 0.1.28. Both are in `backend/third_party/`.
