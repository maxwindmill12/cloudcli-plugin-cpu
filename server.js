// CPU Usage plugin backend — reads /proc on request, keeps ~1s-fresh previous
// sample so each request reports the last second's usage. Idle otherwise.
import http from 'node:http';
import fs from 'node:fs';

function readCpuTimes() {
  const out = [];
  for (const line of fs.readFileSync('/proc/stat', 'utf8').split('\n')) {
    const m = line.match(/^(cpu\d*)\s+(.*)$/);
    if (!m) continue;
    const t = m[2].split(/\s+/).map(Number);
    // idle + iowait counts as idle; the rest of the columns are busy
    out.push({ idle: t[3] + (t[4] ?? 0), total: t.reduce((a, b) => a + b, 0) });
  }
  return out;
}

let prev = readCpuTimes();
setInterval(() => { prev = readCpuTimes(); }, 1000);

function sample() {
  const cur = readCpuTimes();
  const usageOf = (p, c) => {
    const dTotal = c.total - p.total;
    if (dTotal <= 0) return 0;
    return Math.min(100, Math.max(0, (1 - (c.idle - p.idle) / dTotal) * 100));
  };
  const cores = cur.slice(1).map((c, i) => usageOf(prev[i + 1] ?? c, c));
  prev = cur;

  const mem = {};
  for (const line of fs.readFileSync('/proc/meminfo', 'utf8').split('\n')) {
    const m = line.match(/^(\w+):\s+(\d+) kB$/);
    if (m) mem[m[1]] = Number(m[2]) * 1024;
  }
  const total = mem.MemTotal ?? 0;
  const used = total - (mem.MemAvailable ?? 0);

  return {
    cpu: cores.length ? cores.reduce((a, b) => a + b, 0) / cores.length : 0,
    cores,
    loadavg: fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).map(Number),
    mem: { used, total, pct: total > 0 ? (used / total) * 100 : 0 },
  };
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url?.startsWith('/sample')) {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(sample()));
    return;
  }
  res.writeHead(404).end('not found');
});

server.listen(0, '127.0.0.1', () => {
  // Signal readiness to the host — this JSON line is required
  console.log(JSON.stringify({ ready: true, port: server.address().port }));
});
