import liveUpdates from "../../api/live-updates.js";
import { netlifyHandler } from "../../server/http.js";

export const config = { path: "/api/live-updates" };
export default netlifyHandler(liveUpdates);
