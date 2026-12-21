import sync from "../../api/sync-updates.js";
import { netlifyHandler } from "../../server/http.js";

export const config = { path: "/api/sync-updates" };
export default netlifyHandler(sync);
