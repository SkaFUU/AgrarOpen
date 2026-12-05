// Kleiner Webserver für den Prototyp: liefert den Ordner prototyp/ im Heimnetz aus, damit Handy und Tablet ihn öffnen können.
// Aufruf: node tools/serve.js   (oder "Prototyp starten.cmd" doppelklicken)
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const root = path.join(__dirname, '..', 'prototyp'), port = 8080;
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json', '.png':'image/png', '.svg':'image/svg+xml' };

http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, path.normalize(p));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type':types[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store' });
    res.end(data);
  });
}).listen(port, '0.0.0.0', () => {
  console.log('AgrarOpen-Prototyp läuft. Im Browser öffnen:');
  console.log(`  am PC:    http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  im WLAN:  http://${a.address}:${port}`);
  console.log('Beenden: dieses Fenster schließen.');
});
