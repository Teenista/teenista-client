import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '../public');
const enableWorker = process.argv.includes('--pwa');
const port = Number(process.env.PORT ?? 5173);
const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};

const respond = (response, status, type, content, method) => {
    response.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; worker-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
    });
    response.end(method === 'HEAD' ? undefined : content);
};

const json = (response, status, data, method) => respond(response, status, 'application/json; charset=utf-8', JSON.stringify(data), method);

const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const method = request.method;
    if (url.pathname === '/api.php') {
        if (method === 'GET' && url.searchParams.get('r') === 'boot') {
            return json(response, 200, {
                release: 64, preview: true, secondStep: false, user: null, badges: [],
                settings: { name: 'Teenista Development', badWords: '', groups: false, groupCreation: false, homeMoves: 0 },
                time: Math.floor(Date.now() / 1000),
            }, method);
        }
        // Local preview never contacts production or performs account operations.
        return json(response, 501, { error: 'setup' }, method);
    }
    if (method !== 'GET' && method !== 'HEAD') return json(response, 405, { error: 'method' }, method);
    if (url.pathname === '/sw.js' && !enableWorker) return json(response, 404, { error: 'preview' }, method);

    const aliases = { '/': '/index.html', '/manifest.php': '/manifest.webmanifest' };
    try {
        const path = resolve(publicDir, '.' + decodeURIComponent(aliases[url.pathname] ?? url.pathname));
        if (!path.startsWith(publicDir + sep)) return json(response, 403, { error: 'path' }, method);
        const type = types[extname(path)];
        if (!type) return json(response, 404, { error: 'notFound' }, method);
        const content = await readFile(path);
        respond(response, 200, type, content, method);
    } catch (error) {
        json(response, error instanceof URIError ? 400 : 404, { error: 'notFound' }, method);
    }
});

server.listen(port, '127.0.0.1', () => {
    console.log(`Teenista development preview: http://localhost:${port}`);
    console.log('The preview uses local fixture data. Real account operations are unavailable.');
});
