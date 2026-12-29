# Limits

What N of 2 does not do, and what has not been shown yet.

## It finds candidates, not diagnoses

Two children with the same signs can have different diseases, and children with one disease can look different. A diagnosis needs doctors and usually a shared gene. A letter from N of 2 says which signs two children share, and nothing about a cause.

## The matching misses more than it finds

- **About two of three true pairs are missed** on the first question. The page therefore never says that nobody matches. A sealed question is compared again whenever a child joins a list. With a second child with the same disease on the lists, the same questions found 44 of 100 pairs instead of 34.
- **Most pairs that a coordinator sees are wrong.** If 15% of askers have a match in one of the lists, that is about 22 wrong pairs for each right one. The 15% is an assumption. The desk tells the coordinator both numbers.

- **Everyday names find less than a doctor's.** With the names that the reports themselves use, 46 to 47 of 100 true pairs are found instead of 34 to 37, and more wrong ones with them. More than a third of the signs in the reports have no everyday name in the ontology at all. A parent can print a page on which the doctor writes more exact names. This demo cannot take them in, because the signs of each child are fixed.

These numbers come from published case reports, asked with at most eight everyday signs ([how they were measured](../evidence/matching.md)). Real families may describe their children in other ways. Some of the people in the reports were adults by then, and a small child may not show every sign yet.

The list of signs is in English. We typed the sentences of 32 made-up texts into its search. In English that brought up 17 of 40 signs, and in Indonesian, Spanish and French at most one ([the texts and the numbers](../evidence/parents-words.md)). An agent may be able to read such a story and look for the English words, but nobody has tried that with a real model yet. Without a model, a visitor ticks the signs in English.

## Without an AI key, the assistant is a script

It plays the same agents and uses their real tools, but it only knows the questions that a page suggests and the two made-up stories. It says so when it is asked anything else. A visitor who adds an AI key gets a real model with the same instructions. Nobody has tried one yet, so we do not know how well it follows them.

A site can also pay for a model itself. The script then only stands in when that model does not answer, and the page says so. None of these eight sites pays for one yet.

A free key may reach its limit. To compare the rules of six registries, the helper asks six other sites, and that takes at least 14 calls to the model, some of them at the same time. When a provider refuses one, the chat says so, and the buttons still work.

## Only Chrome has shown these pages

The stories run in Chrome on one computer, in windows from 320 to 2,560 pixels wide. No real phone, no screen reader, and neither Safari nor Firefox has been tried yet. The front page moves with the newest means of a stylesheet. In a browser that does not have them, its scenes should stand still and complete.

## One team made all eight sites

The sites have separate addresses, databases and keys, and they treat each other as strangers. The same people wrote all of them, though, and they run with one hosting provider. Six real registries would bring their own staff, rules and doubts. No coordinator, genetic counsellor or parent outside the team has tried it yet.

## Registries that work together can link a question

Each registry gets a question under another random number. In this demo they also get the number of the visit, so that you can walk from one site to the next. Even without it, two registries could recognise a question by its exact list of signs. A family that does not want this has to choose its registries accordingly.

## A registry learns more than the signs

The registry carries the letter between the two homes. Its server reads the first names and the country that the families allow in it, and it does not keep them. A dishonest registry could ask a home for them and never send the letter. It could also put five well-chosen packages to a home, and then know everything that family would accept.

Homes that encrypt the letter for each other would keep the names from the registry. This is not built.

## A family that runs its own server can see a little more

No page tells a family that a registry has opened a door to it. A family that runs its home on its own server could read that from the database, and would know that a coordinator is looking closer. In this demo its server could also open the coordinator's desk, for the reason below.

## Changing seats is part of the demo

You can walk from the parent's page to a coordinator's desk, back, and on to the other family, without an account. That is how one visitor can see all sides. In real use, coordinators would sign in to their own registry, and no link would lead there from a family's page.

The site you leave signs the link to the next one. A dishonest site could sign one for itself. Within a visit, the asking family's home could then sit down at the desk of a registry, and a registry at the page of the other family.

Whoever gets your link within five minutes sits down in your visit, and a link from somebody else puts you in theirs. All families in it are made up. Do not type anything private.

## Agents can change the page without asking

An agent can mark signs in the story, fill in wishes for a first contact, or draft a note. Those stay on the page until the person presses a button. No sign goes to a registry without a yes. The same question shows the wishes for a first contact, because the page later answers a registry by them, and does not ask again. The page can show them, but it cannot know whether somebody reads them.

## A model can retell the story

The page stops a request that holds words of the story. It cannot recognise a story that a model has retold or translated. Such a request is shown on a card with all of its words, and somebody has to notice what it says before they press "Allow". [What else is not stopped](security.md#what-this-does-not-stop).

## Small differences in time can hide in the network

The [leak check](../tools/leak-check/README.md) compares how long the registries take to answer with and without a close child in their lists. It found no difference on one computer, and none over the internet from one place far away, where it does find one of 10 ms ([the numbers](../evidence/leak-online.json)). Smaller ones could stay hidden there. Somebody with a server next to a registry could measure more finely than we did.

## Before a real family could use it

At least this is missing: sign-in for coordinators, a review by an ethics board, consent that fits the law of each country for a child's health data, an independent security audit, and registries that agree to run it.
