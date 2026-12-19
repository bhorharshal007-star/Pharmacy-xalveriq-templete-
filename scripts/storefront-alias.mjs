// The earlier local demo bookmark now opens the store served by the owner application.
import { createServer } from 'node:http';

createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const incoming = new URL(request.url, 'http://127.0.0.1:8789');
  const destination = new URL('http://127.0.0.1:8787');
  destination.pathname = incoming.pathname;
  destination.search = incoming.search;
  response.writeHead(302, { Location: destination.href, 'Cache-Control': 'no-store' }).end();
}).listen(8789, '127.0.0.1', () => console.log('Local storefront opens the owner application on port 8787.'));
