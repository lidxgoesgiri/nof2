import { frontPanel } from "./panel-front.js";
import { readingPage, startPage } from "./start.js";

const page = readingPage("/policy");
startPage(page, { view: frontPanel(page), greeting: "I can explain what this registry does with a family's question. What would you like to know?" });
