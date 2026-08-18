// Minimal shared store for the two-VM Playwright sandbox.
// Runs on the HOST. Both VMs hit it over HTTP for add + retrieve only.
// No DB engine, no dependencies — a JSON file plus Node's built-in http module.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 4300;
const DB_FILE = path.join(__dirname, 'shared-db.json');

function readDb() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeDb(entries) {
  fs.writeFileSync(DB_FILE, JSON.stringify(entries, null, 2));
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && req.url === '/entries') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(readDb()));
  }

  if (req.method === 'POST' && req.url === '/entries') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      let entry;
      try {
        entry = JSON.parse(body);
      } catch {
        res.writeHead(400);
        return res.end('invalid json');
      }
      const entries = readDb();
      entries.push({ ...entry, receivedAt: new Date().toISOString() });
      writeDb(entries);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(entries[entries.length - 1]));
    });
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`shared-db listening on 0.0.0.0:${PORT}`);
});
