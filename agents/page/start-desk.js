import { desk } from "./desk.js";
import { deskPanel } from "./panel-desk.js";
import { startPage } from "./start.js";

startPage(desk, { view: deskPanel(desk), greeting: "I can tell you what waits on this desk, write a short note about a pair, and settle the terms of a first contact with both homes. What would you like to do first?",
  opened: "New demo world. To see your own question, come here from the family page.", arrived: () => `You are now at ${desk.get().desk?.registry.name ?? "another"}'s desk.` });
