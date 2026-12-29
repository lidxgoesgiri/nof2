# parents-words

Thirty-two short texts in which a parent describes a child, together with the answers: which signs of the [Human Phenotype Ontology](https://hpo.jax.org/) each sentence tells. They are for anybody who builds something that turns the words of a family into such signs.

- **Eight made-up children, each told in English, Indonesian, Spanish and French.** The four versions say the same, sentence by sentence.
- **Five signs in each text, in everyday words.** That makes 40 different signs in every language.
- **Two sentences to stumble over.** One names a sign that the child does not have: somebody only asked about it, or a relative has it. The other one says nothing about any sign.

```json
{
  "child": "a boy of six",
  "of": ["", "HP:0001249", "HP:0004322", "HP:0005280", "HP:0000369", "not HP:0000486", "HP:0001763"],
  "en": ["He is six and starts school this autumn.", "He understands things and learns like a child of three.", "…"],
  "id": ["Umurnya enam tahun dan tahun ini ia masuk sekolah.", "Ia memahami sesuatu dan belajar seperti anak tiga tahun.", "…"]
}
```

`of` says what each sentence tells: a sign, a sign that the child does not have, or nothing.

## Try your own reader on them

[`texts.json`](texts.json) needs nothing else. To count the way this project does, write a small file beside it. It runs inside this project, because it looks up in the ontology which signs are neighbours:

```ts
import { count, TEXTS } from "./parents-words.ts";
import { read } from "./my-reader.ts"; // gives back signs, such as [{ id: "HP:0001252", quote: "like a rag doll" }]

for (const text of TEXTS) console.log(text.language, text.child, count(text, await read(text.sentences.map(({ text }) => text).join(" "))));
```

A sign counts as found when it is the same one, or the one directly above or below it in the ontology. `denied` is 1 when the sign that the child does not have was marked, and `others` lists what nobody spoke about.

## What it found here

`npm run words` tries the search of this project alone, without a language model ([the numbers](../../evidence/parents-words.md)). Typed in as they are, the English sentences bring up 17 of their 40 signs. In the other three languages it is one at most, because the list of signs is in English.

`npm run model -- --words --keep` lets a real language model read them, through the same agent and the same page that a visitor has. Nobody has run it yet. `npm run model -- --words --script` puts a reader who makes no mistake in its place, to try the way there and the count.

## How they were made

- **The signs** have an everyday name in the ontology, and a parent can see them, hear them or be told about them. They are the first forty of that kind, going down the list by how many of the registries' 350 published cases have them. Signs with the same number of cases go by their code. Left out on the way were eight that need a test, a scan or a doctor's hands, such as an enlarged spleen, four narrower forms of a sign that was already there, and undescended testicles.
- **The words** are what a parent could say. Where parents use the name of a sign themselves, such as "flat feet", the text has it too.
- **The answers** were written with the texts, before anything was counted, and none was changed afterwards.

## What it can not tell

- We made up the texts and the answers ourselves. No parent, no doctor and no translator has checked them.
- Real parents tell longer stories, in which one sign is spread over several sentences and another is only hinted at. A reader who does well here can still fail there.
- With 40 signs in each language, one sign more or less is two and a half points of a hundred. Small differences mean nothing.
