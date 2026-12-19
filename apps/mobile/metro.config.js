// Metro configuration. The one addition: when PP_API_PROXY_PORT is set (by `npm run phone`),
// requests to /api on the dev server are passed to the Player+ API on this computer. The phone
// already reaches the dev server, through Expo's tunnel if need be, so the API needs no public
// address of its own.
const http = require('node:http');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const apiPort = Number(process.env.PP_API_PROXY_PORT || 0);

if (apiPort) {
  const previous = config.server?.enhanceMiddleware;
  config.server = {
    ...config.server,
    enhanceMiddleware(middleware, server) {
      const next = previous ? previous(middleware, server) : middleware;
      return (req, res, done) => {
        if (!req.url || !req.url.startsWith('/api/')) return next(req, res, done);
        const upstream = http.request({ host: '127.0.0.1', port: apiPort, method: req.method, path: req.url, headers: req.headers }, (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        });
        upstream.on('error', () => {
          if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ error: { code: 'api_down', message: 'The Player+ API is not running on the computer.' } }));
        });
        req.pipe(upstream);
      };
    },
  };
}

module.exports = config;
