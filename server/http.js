// Public directory data only. No cookies or credentials are accepted by these routes.
export function publicGet(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "GET") return true;
  if (req.method === "OPTIONS") res.status(204).end();
  else {
    res.setHeader("Allow", "GET, OPTIONS");
    res.status(405).json({ error: "method" });
  }
  return false;
}

// Netlify v2 uses Web Requests. Keep the Vercel route logic in one place.
export function netlifyHandler(handler) {
  return async request => {
    const headers = new Headers();
    const req = {
      method: request.method, headers: Object.fromEntries(request.headers),
      query: Object.fromEntries(new URL(request.url).searchParams),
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
    await handler(req, res);
    return response;
  };
}
