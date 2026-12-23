import { dialogsOf } from "../actions/family-helper.js";
import { home } from "./home.js";
import { homePanel } from "./panel-home.js";
import { startPage } from "./start.js";

startPage(home, { view: homePanel(home), dialogs: dialogsOf(home), opened: "New demo world. It lasts 72 hours. Questions and letters from an earlier visit are no longer here.",
  arrived: () => "You are now in the second family home.",
  greeting: () => Object.values(home.get().samples).some(({ can_ask }) => can_ask) ? "I can find the signs in the story, compare the rules of the registries, and ask the ones you tick. What would you like to do first?"
    : "I can put your wishes for a first contact on this page. What would suit you?" });
