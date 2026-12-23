import { lettersRoom } from "./panel-letters.js";
import { questionRoom } from "./panel-question.js";
import { sentRoom } from "./panel-sent.js";
import { wishesRoom } from "./panel-wishes.js";

const VIEWS = { question: questionRoom, sent: sentRoom, wishes: wishesRoom, letters: lettersRoom };
/** Everything a family can see and do without an assistant, one room at a time. Behind the front page the first one stands ready. @param {import("./home-parts.js").Home} home */
export const homePanel = home => () => VIEWS[home.get().tab || "question"](home);
