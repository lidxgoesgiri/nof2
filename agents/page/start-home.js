import { dialogsOf } from "../actions/family-helper.js";
import { home } from "./home.js";
import { homePanel } from "./panel-home.js";
import { startPage } from "./start.js";

startPage(home, { view: homePanel(home), dialogs: dialogsOf(home), greeting: "I can find the signs in the story, compare the rules of the six registries, and ask the ones you tick. What would you like to do first?" });
