// CPU Usage plugin frontend — polls /sample every 3s while the tab is open,
// shows total CPU + per-core bars, sparkline history and memory.
const INTERVAL_MS = 3000;
const HISTORY = 120; // 6 minutes of samples

export function mount(container, api) {
  const root = document.createElement('div');
  container.appendChild(root);

  const history = [];
  let lastError = null;
  let timer = null;
  let unsubContext = null;
  let theme = api.context.theme === 'dark' ? 'dark' : 'light';

  function colors() {
    return theme === 'dark'
      ? { bg: '#0e0e1a', surface: '#13131f', border: '#26263a', text: '#e2e0f0', muted: '#8a87a8', accent: '#fbbf24', ok: '#34d399', warn: '#f59e0b', high: '#f43f5e' }
      : { bg: '#fafaf9', surface: '#ffffff', border: '#e4e2ea', text: '#1a1926', muted: '#77738f', accent: '#d97706', ok: '#059669', warn: '#d97706', high: '#e11d48' };
  }

  function pctColor(p, c) {
    return p < 55 ? c.ok : p < 85 ? c.warn : c.high;
  }

  function html(c) {
    const last = history[history.length - 1];
    return `
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:16px">
        <span style="font-size:0.7rem;color:${c.muted};letter-spacing:0.12em;text-transform:uppercase">host system &middot; live (3s refresh)</span>
        ${lastError ? `<span style="font-size:0.68rem;color:${c.high}">rpc: ${lastError}</span>` : ''}
      </div>
      ${!last ? `<div style="color:${c.muted};font-size:0.8rem">loading…</div>` : `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px">
        ${statCard('cpu', `${last.cpu.toFixed(0)}%`, pctColor(last.cpu, c), c)}
        ${statCard('memory', `${last.mem.pct.toFixed(0)}%`, pctColor(last.mem.pct, c), c)}
        ${statCard('loadavg', `${last.loadavg.map((n) => n.toFixed(2)).join(' / ')}`, '#8881a8', c)}
      </div>
      <div style="background:${c.surface};border:1px solid ${c.border};border-radius:6px;padding:16px;margin-bottom:10px">
        <div style="font-size:0.62rem;color:${c.muted};letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px">
          cpu history <span style="text-transform:none;letter-spacing:0">${history.length > 1 ? `· ${history[history.length - 1].cpu.toFixed(0)}% now, peak ${Math.max(...history.map((h) => h.cpu)).toFixed(0)}%` : ''}</span>
        </div>
        <canvas id="cpu-spark" width="600" height="80" style="display:block;width:100%;height:80px"></canvas>
      </div>
      <div style="background:${c.surface};border:1px solid ${c.border};border-radius:6px;padding:16px">
        <div style="font-size:0.62rem;color:${c.muted};letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px">
          ${last.cores.length} cores
        </div>
        ${last.cores.map((p, i) => `
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
            <div style="width:42px;font-size:0.68rem;color:${c.muted};flex-shrink:0">cpu${i}</div>
            <div style="flex:1;height:5px;background:${c.border};border-radius:2px;overflow:hidden">
              <div style="height:100%;width:${p.toFixed(0)}%;background:${pctColor(p, c)};border-radius:2px;transition:width .5s ease"></div>
            </div>
            <div style="width:34px;font-size:0.68rem;color:${c.muted};text-align:right;flex-shrink:0">${p.toFixed(0)}%</div>
          </div>`).join('')}
      </div>`}
    `;
  }

  function statCard(label, value, color, c) {
    return `
      <div style="background:${c.surface};border:1px solid ${c.border};border-radius:6px;padding:16px">
        <div style="font-size:1.5rem;font-weight:700;letter-spacing:-0.03em;line-height:1;color:${color}">${value}</div>
        <div style="font-size:0.65rem;color:${c.muted};margin-top:6px;letter-spacing:0.1em;text-transform:uppercase">${label}</div>
      </div>`;
  }

  function drawSpark(c) {
    const canvas = root.querySelector('#cpu-spark');
    if (!canvas || history.length < 2) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // grid lines at 0/50/100
    ctx.strokeStyle = c.border;
    ctx.beginPath();
    for (const y of [0, h / 2, h - 1]) {
      ctx.moveTo(0, y); ctx.lineTo(w, y);
    }
    ctx.stroke();

    const xs = (i) => (i / (history.length - 1)) * (w - 2) + 1;
    const ys = (v) => h - 2 - (v / 100) * (h - 4);

    ctx.beginPath();
    history.forEach((s, i) => (i ? ctx.lineTo(xs(i), ys(s.cpu)) : ctx.moveTo(xs(0), ys(s.cpu))));
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // fill under the line
    ctx.lineTo(xs(history.length - 1), h - 2);
    ctx.lineTo(xs(0), h - 2);
    ctx.closePath();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = c.accent;
    ctx.fill();
    ctx.globalAlpha = 1;

    // recent point
    const last = history[history.length - 1];
    const r = 3;
    ctx.beginPath();
    ctx.arc(xs(history.length - 1), ys(last.cpu), r, 0, Math.PI * 2);
    ctx.fillStyle = pctColor(last.cpu, c);
    ctx.fill();
  }

  function render() {
    const c = colors();
    root.style.cssText = `height:100%;overflow-y:auto;box-sizing:border-box;padding:20px;background:${c.bg};color:${c.text};font-family:ui-monospace,'JetBrains Mono',monospace;font-size:0.85rem`;
    root.innerHTML = html(c);
    drawSpark(c);
  }

  async function poll() {
    try {
      const s = await api.rpc('GET', '/sample');
      lastError = null;
      history.push(s);
      if (history.length > HISTORY) history.shift();
      if (!document.hidden) render();
    } catch (err) {
      // keep polling — a transient rpc failure shouldn't kill the tab
      lastError = err.message;
      if (!document.hidden) render();
    }
  }

  render();
  poll();
  timer = setInterval(poll, INTERVAL_MS);
  unsubContext = api.onContextChange((ctx) => {
    theme = ctx.theme === 'dark' ? 'dark' : 'light';
    render();
  });

  container._cpuCleanup = () => {
    clearInterval(timer);
    unsubContext?.();
    root.remove();
  };
}

export function unmount(container) {
  container._cpuCleanup?.();
  delete container._cpuCleanup;
  container.innerHTML = '';
}
