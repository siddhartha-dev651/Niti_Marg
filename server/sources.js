const examSites = new Set(["nta.ac.in","www.nta.ac.in","ibps.in","www.ibps.in","sbi.co.in","www.sbi.co.in","bank.sbi","sbi.bank.in","www.sbi.bank.in","ibpsreg.ibps.in","jeeadv.ac.in","www.jeeadv.ac.in","gate2026.iitg.ac.in","www.icai.org","icai.org"]);

export function allowed(url, boards) {
  try {
    const u=new URL(url);
    if(u.protocol!=="https:" || u.port || u.username || u.password || u.href.length>2048 ||
       /(?:https?:|\/\/|\\)/i.test(decodeURIComponent(u.pathname+u.search))) return null;
    const h=u.hostname;
    if(!/^[a-z\d-]+(?:\.[a-z\d-]+)*\.(gov|nic)\.in$/.test(h) && !(boards && examSites.has(h))) return null;
    return {url:u.href,host:h.replace(/^www\./,"")};
  } catch {return null}
}
// Never fetch model-proposed URLs. Unwrap Google citations only on Google's fixed host,
// without following redirects to a target or sending any cookies, image data or API key.
export async function citation(chunk,boards) {
  const raw=chunk?.web?.uri;
  const direct=allowed(raw,boards);
  if(direct) return direct;
  try {
    const u=new URL(raw);
    if(u.origin!=="https://vertexaisearch.cloud.google.com" || u.username || u.password ||
       !u.pathname.startsWith("/grounding-api-redirect/") || u.href.length>8192) return null;
    const r=await fetch(u,{redirect:"manual",signal:AbortSignal.timeout(3800)});
    const target=r.headers.get("location");
    await r.body?.cancel();
    return r.status>=300 && r.status<400 ? allowed(target,boards) : null;
  } catch {return null}
}
