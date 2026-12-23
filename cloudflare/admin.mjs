// Painel admin na Cloudflare: os arquivos são servidos direto; aqui só o atalho do CifraClub.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cifra = url.pathname.match(/^\/proxy\/cifraclub\/(.*)$/);
    if (cifra && (request.method === 'GET' || request.method === 'POST')) {
      const r = await fetch(`https://apicifraclub-1.onrender.com/${cifra[1]}${url.search}`, {
        method: request.method,
        headers: { 'Content-Type': request.headers.get('Content-Type') || 'application/json' },
        body: request.method === 'POST' ? await request.text() : undefined,
      });
      return new Response(r.body, {
        status: r.status,
        headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/json', 'Cache-Control': 'no-store' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
