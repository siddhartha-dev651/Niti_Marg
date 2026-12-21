import updates from "../../api/updates.js";
import { netlifyHandler } from "../../server/http.js";

export const config = { path: "/api/updates" };
export default netlifyHandler(updates);
