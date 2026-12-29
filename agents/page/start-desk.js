import { desk } from "./desk.js";
import { deskKeeps } from "./guard.js";
import { deskPanel } from "./panel-desk.js";
import { tell, why } from "./parts.js";
import { startPage } from "./start.js";

let shown = "";
/** A family can take its question back while a coordinator reads the pair. */
const sayWhenGone = () => {
  const { open, desk: now } = desk.get();
  if (shown && !open && !now?.pairs.some(({ name }) => name === shown)) tell(why({ reason: "no_such_pair" }), { bad: true });
  shown = open?.name ?? "";
};

startPage(desk, { view: deskPanel(desk), keeps: deskKeeps, greeting: "I can tell you what waits on this desk, write a short note about a pair, and settle the terms of a first contact with both homes. What would you like to do first?",
  opened: "New demo world. To see your own question, come here from the family page.", arrived: () => `You are now at ${desk.get().desk?.registry.name ?? "another"}'s desk.`, begin: () => { desk.subscribe(sayWhenGone); } });
