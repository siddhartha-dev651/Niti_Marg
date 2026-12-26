import liveNews from "../../api/live-news.js";
import { netlifyHandler } from "../../server/http.js";

export const config = { path: "/api/live-news" };
export default netlifyHandler(liveNews);
