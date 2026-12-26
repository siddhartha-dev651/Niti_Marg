import voiceSearch from "../../api/voice-search.js";

export const config = { path: "/api/voice-search", rateLimit: { windowLimit: 15, windowSize: 60, aggregateBy: ["ip", "domain"] } };

export default async function handler(request) {
  const headers = new Headers();
  const req = {
    method: request.method,
    headers: Object.fromEntries(request.headers),
    query: Object.fromEntries(new URL(request.url).searchParams),
    rawBody: request.method === "POST" ? Buffer.from(await request.arrayBuffer()) : Buffer.alloc(0),
  };
  let response;
  const res = {
    setHeader: (name, value) => headers.set(name, value),
    status(status) {
      return {
        json: data => { response = Response.json(data, { status, headers }); },
        end: () => { response = new Response(null, { status, headers }); },
      };
    },
  };
  await voiceSearch(req, res);
  return response;
}
