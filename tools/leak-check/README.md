# leak-check

A registry that answers "received" to every question can still give away that somebody in its list looks alike: by a header, by a word, or by taking a little longer to answer. This tool looks for that.

It sends requests of two kinds that differ only in the hidden fact, one at a time and in mixed order. Then it compares everything the asking side can see:

- **Status, headers and body** must be the same in all answers. `Date` and `X-Request-Id` are left out.
- **Time** is compared with the two-sided Mann-Whitney test. A difference that would come up by chance less than once in a hundred times is measured again with fresh requests. Twice in a row counts as a leak.

One file, no packages, Node 20 or newer.

## Use it on your own site

Write a small file that knows how to ask your site, for example `my-registry.mjs`:

```js
import { alike, unlike } from "./my-test-questions.mjs"; // pair them: same length, same form

const ask = signs => async () => {
  const response = await fetch("http://localhost:3000/questions", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ signs }),
  });
  return { status: response.status, headers: response.headers, body: await response.text() };
};

export default async () => ({
  checks: [{ name: "Leaving a question", round: async () => ({ match: alike.map(ask), none: unlike.map(ask) }) }],
});
```

```sh
node leak-check.mjs my-registry.mjs --out report.json
```

It ends with exit code 1 when it finds a leak. Point it only at a site that is yours: it sends hundreds of requests.

- `round` is called again for a second measurement, so it must prepare requests that can still be sent.
- An answer may bring its own `ms`. Otherwise the time from the request to the end of the answer counts.
- A check with `control: true` has a leak built in, and fails when that leak is not found. Without one, "nothing found" can also mean that the measurement is too coarse. A busy computer hides small differences; more requests bring them back.

## What it found here

`npm run leak` asks the six sample registries of this project over HTTP, on one computer. One run is kept in [`evidence/leak.json`](../../evidence/leak.json). How they are asked is in [`backend/scripts/leak.ts`](../../backend/scripts/leak.ts).

`npm run leak:online` asks the same registries on the internet, from one computer far away ([one run](../../evidence/leak-online.json), [how](../../backend/scripts/leak-online.ts)). It found no difference there. Its control adds 10 ms to every match, and it did find those.

The first run found a real leak. Taking a question back took 3.86 ms when a coordinator had already opened a contact and 3.41 ms when not, because there was one more thing to write down. Whoever called the slower answer a match was right 60 times in 100. Now every question goes back after the same tenth of a second.

## What it can not tell

It only finds a difference that is larger than the noise. Over the internet the network makes that noise, and it hides small differences from this tool and from an observer in the same place alike. An observer closer to the server sees more.
