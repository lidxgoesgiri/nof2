// The rules of every registry in directory.json. tools/registry-kit writes this file.
import rules1 from "./reg-1/policy.json" with { type: "json" };
import rules2 from "./reg-2/policy.json" with { type: "json" };
import rules3 from "./reg-3/policy.json" with { type: "json" };
import rules4 from "./reg-4/policy.json" with { type: "json" };
import rules5 from "./reg-5/policy.json" with { type: "json" };
import rules6 from "./reg-6/policy.json" with { type: "json" };

export default { "reg-1": rules1, "reg-2": rules2, "reg-3": rules3, "reg-4": rules4, "reg-5": rules5, "reg-6": rules6 };
