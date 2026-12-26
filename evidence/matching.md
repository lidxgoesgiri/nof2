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

## What the question says matters more than the rule

The same papers ask again in other words. The lists, the rule and the reference questions stay as they are.

| A question holds | True pairs shown | The same with third papers | Wrong pairs per question | Wrong pairs for each right one |
|---|---|---|---|---|
| at most 4 everyday names | 27% to 28% | 23% to 26% | 1.1 | 28 |
| at most 8 everyday names, as above | 34% to 37% | 31% to 38% | 1.1 | 22 |
| at most 12 everyday names | 37% to 39% | 35% to 40% | 1.2 | 23 |
| at most 8 medical names | 46% to 47% | 40% to 43% | 1.7 | 27 |
| at most 12 medical names | 50% to 51% | 43% to 48% | 1.9 | 27 |

- An everyday name is one that the Human Phenotype Ontology marks as a layperson's. A medical name is the one that the paper itself uses.
- More true pairs come with more wrong ones. In every row a coordinator decides.
- This is why a parent can print one page for the child's doctor, with room for more exact names.

### Signs without an everyday name

Of the 8,051 signs in these reports, 37% have no everyday name in the ontology. A parent can then only use a wider one. These are missing most often:

| Medical name | Reports | The nearest everyday name |
|---|---|---|
| [Global developmental delay](https://hpo.jax.org/browse/term/HP:0001263) | 164 | Abnormality of the nervous system |
| [Delayed ability to walk](https://hpo.jax.org/browse/term/HP:0031936) | 53 | Delayed motor skills |
| [Motor delay](https://hpo.jax.org/browse/term/HP:0001270) | 46 | Abnormality of the nervous system |
| [Scoliosis](https://hpo.jax.org/browse/term/HP:0002650) | 45 | Abnormal curve of the backbone |
| [Long philtrum](https://hpo.jax.org/browse/term/HP:0000343) | 32 | Abnormality of upper lip |
| [Thin corpus callosum](https://hpo.jax.org/browse/term/HP:0033725) | 28 | Abnormal shape of forebrain |
| [Ventriculomegaly](https://hpo.jax.org/browse/term/HP:0002119) | 27 | Abnormal shape of brain |
| [Frontal bossing](https://hpo.jax.org/browse/term/HP:0002007) | 26 | Abnormality of the forehead |
| [Decreased circulating IgG concentration](https://hpo.jax.org/browse/term/HP:0004315) | 23 | Decreased circulating antibody level |
| [Delayed ability to sit](https://hpo.jax.org/browse/term/HP:0025336) | 23 | Delayed motor skills |
| [Decreased circulating IgA concentration](https://hpo.jax.org/browse/term/HP:0002720) | 21 | Decreased circulating antibody level |
| [Babinski sign](https://hpo.jax.org/browse/term/HP:0003487) | 20 | Abnormality of movement |
| [Elevated circulating aspartate aminotransferase concentration](https://hpo.jax.org/browse/term/HP:0031956) | 20 | High liver enzymes |
| [Optic atrophy](https://hpo.jax.org/browse/term/HP:0000648) | 19 | Optic nerve issue |
| [Sensorineural hearing impairment](https://hpo.jax.org/browse/term/HP:0000407) | 17 | Deafness |

### Why absent signs are not used

It seems natural that a sign which the other child does not have speaks against a pair. In these reports it speaks for one: a sign of the question is written down as absent in 11.5% of the cases when the other report is about the same disease, and in 2.0% when it is about another one.
The likely reason: authors write down what is missing when other patients with that disease have it. A rule that learned from this would look good here, and be wrong for a parent who says what they do not see.

Sources: Human Phenotype Ontology 2026-12-09; phenopacket-store 0.1.28. Both are in `backend/third_party/`.
