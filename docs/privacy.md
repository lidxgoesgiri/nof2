# Who sees what

Every child, story and family here is made up, or comes from a published paper. The rules below are written for real families all the same, and the code follows them.

| | The story | The ticked signs | Whether a child is close | What a family wants for a first contact |
|---|---|---|---|---|
| **The parent** | Yes | Yes | Only by letter | Their own |
| **Server of the asking family's home** | Not kept. It reads the chat when the parent has no AI key of their own | Yes | It learns that a registry has opened a door, but no page shows this | Its own family's |
| **Each registry that was asked** | No | Yes | Yes, in its own list | Only yes or no to what it proposes, and what the family would rather have |
| **The other family** | No | Only the shared ones, in the letter | Only by letter | No |
| **The model provider** | Yes, when the parent lets an agent read it | Yes, when an agent works with them | When a coordinator uses an agent | What a parent types in the chat, and answers to proposals |

The server of the listed family's home learns that a door was opened too, and nothing about the signs until a letter comes. Nothing goes to a model provider without an AI key, or without the agents. Every step has a button.

A letter can hold a first name and a country, when both families allow it. The registry carries the letter, so its server reads them too. It does not keep them. [What a dishonest registry could do](limits.md#a-registry-learns-more-than-the-signs).

## What a registry holds

For each question: its number, the number of the visit, the home it came from, whether the child is made up or from a paper, the number of that paper, the signs, the version of the rules the parent agreed to, when it arrived, and when it will be deleted. There is no field for a name or a story, so a home could not send one: a question with an extra field is refused ([`questions.ts`](../backend/src/registry/questions.ts)).

The button "See what each registry holds" asks every registry for that row and shows it to the parent.

Each registry gets the question under another random number. [Registries that work together can still link them](limits.md).

## Why "received" tells nothing

A family that heard "we may have somebody" and then nothing would be worse off than before. A registry that hinted at it would also tell a stranger who is on its list. So:

- A registry does not compare a question when it arrives. It compares when a coordinator opens the desk.
- It answers every question it keeps with the same status, headers and words.
- Taking a question back takes at least a tenth of a second, whether or not a contact was open.
- The family's page closes the same envelope for all of them, and says that it never learns more.

[`tools/leak-check`](../tools/leak-check/README.md) tries to tell the two kinds of question apart from the outside, by content and by time. It found a real leak in an early version. The last runs, [on one computer](../evidence/leak.json) and [over the internet](../evidence/leak-online.json), found none, and each did find the leak that is built into its control.

## What agents never get

The key to a family's door travels as private data that the runtime keeps out of every model call. A [test](../e2e/agents.spec.ts) reads every request to the model and fails if one holds a key. Each courier can pass on the key to one door only. Agents know questions and pairs by short names such as `A1` and `P1`, and no action gives them the name of a child. [More about the agents](../agents/README.md#what-stays-out-of-the-model).

The agents on the parent's page do read the story, and one of them could be talked into passing it on. The page stops every request to another site that holds five words of it in a row. [What it stops, and what it does not](security.md).

No agent can give a verdict, open a contact or send a letter. Sending a question and taking one back open a dialog first. It shows the exact signs and registries.

## Who answers in the chat

With a key of their own, visitors talk to the provider they chose. The browser sends the key and the chat straight there, never to one of these eight sites. On `localhost` only, the contest's runtime also keeps the key in a cookie, so that the local sites share it.

Without a key, the chat goes to the site that the page belongs to, and a script there answers ([`script.ts`](../backend/src/llm/script.ts)). A site can also pay for a model, which none of these eight does yet. Its server then adds its own key and passes the text of the chat on ([`proxy.ts`](../backend/src/llm/proxy.ts)), and "AI model settings" on the page names the company that runs the model. In both cases the site keeps nothing of the chat, and it refuses pictures and files.

## What the logs hold

One line per request: time, request number, site, method, route, status and duration, and for a fault its kind and its place in the code. The number of a question is left out. A visitor's address is turned into a code that is only used to count requests; the nightly round deletes those counts after two days. A [test](../backend/tests/logs.test.ts) reads the log of a whole visit and fails on a sign, a word of a family, or a key.

The company that hosts a site can keep a log of its own, with the address of every request. Such an address can hold the number of a question or a door, and the six terms that a registry proposes to a home. It never holds a sign, a name or a key.

## How long things stay

| What | Until |
|---|---|
| Everything of one visit, on all sites | 72 hours after it began. The nightly round removes it from the database, within about a day |
| A question at a registry | The end of the visit, the registry's own limit, or the moment the parent takes it back |
| The number of a question that was taken back | 73 hours, so that a late copy of it is refused |
| A letter | The end of the visit |
| Doors that still have to be closed at a home | At most seven days |
