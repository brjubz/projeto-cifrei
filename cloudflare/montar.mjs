// Prepara as pastas que a Cloudflare publica. Roda sozinho antes de cada publicação.
// Ficam de fora os arquivos que só valem para a Netlify (_redirects e netlify.toml).
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = new URL('../', import.meta.url);
const pasta = p => fileURLToPath(new URL(p, raiz));
const soNetlify = origem => !/[\\/](_redirects|netlify\.toml)$/.test(origem);

rmSync(pasta('cloudflare/dist'), { recursive: true, force: true });
cpSync(pasta('Cifrei'), pasta('cloudflare/dist/app'), { recursive: true, filter: soNetlify });
cpSync(pasta('Cifrei Admin'), pasta('cloudflare/dist/admin'), { recursive: true, filter: soNetlify });
writeFileSync(pasta('cloudflare/dist/admin/_headers'),
  '/*\n  X-Frame-Options: SAMEORIGIN\n  X-Content-Type-Options: nosniff\n\n/\n  Cache-Control: no-cache\n');
console.log('pastas prontas em cloudflare/dist');
