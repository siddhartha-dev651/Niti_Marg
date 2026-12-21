import search from "../../api/search.js";
import { netlifyHandler } from "../../server/http.js";

export const config = { path: "/api/search", rateLimit: { windowLimit: 45, windowSize: 60, aggregateBy: ["ip", "domain"] } };
export default netlifyHandler(search);
