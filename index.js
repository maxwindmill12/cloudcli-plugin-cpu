// CPU Usage plugin frontend.
//
// The host only lets plugins occupy a tab (slot 'tab') and unmounts the tab
// when the user switches away. To keep a always-visible indicator, this module
// pins a small chip to document.body (outside the plugin container) and leaves
// its poller running across unmounts — the tab is just the one-click activator
// per page load, and shows the detailed (per-core + sparkline) view.

const INTERVAL_MS = 3000;
const HISTORY = 120; // 6 minutes of samples

// ── Module-level singleton: survives tab unmount/remount ───────────────

const state = {
  poller: null,   // setInterval id (alive once started for the page lifetime)
  history: [],    // [{cpu, cores, loadavg, mem}]
  lastError: null,
  theme: 'light',
  hud: null,      // body-pinned chip
  expanded: false,
};

function colors() {
  return state.theme === 'dark'
    ? { bg: 'rgba(19,19,31,.92)', surface: '#13131f', border: '#26263a', text: '#e2e0f0', muted: '#8a87a8', accent: '#fbbf24', ok: '#34d399', warn: '#f59e0b', high: '#f43f5e' }
    : { bg: 'rgba(255,255,255,.94)', surface: '#ffffff', border: '#e4e2ea', text: '#1a1926', muted: '#77738f', accent: '#d97706', ok: '#059669', warn: '#d97706', high: '#e11d48' };
}

function pctColor(p, c) {
  return p < 55 ? c.ok : p < 85 ? c.warn : c.high;
}

function barHtml(label, pct, c) {
  return `
    <div style="display:flex;align-items:center;gap:6px;margin:3px 0">
      <span style="font-size:0.58rem;color:${c.muted};width:24px">${label}</span>
      <span style="flex:1;height:4px;background:${c.border};border-radius:2px;overflow:hidden;display:inline-block">
        <span style="display:block;height:100%;width:${pct}%;background:${pctColor(pct, c)};transition:width .5s ease"></span>
      </span>
      <span style="font-size:0.62rem;font-weight:600;width:30px;text-align:right">${pct.toFixed(0)}%</span>
    </div>`;
}

function statCard(label, value, color, c) {
  return `
    <div style="background:${c.surface};border:1px solid ${c.border};border-radius:6px;padding:16px">
      <div style="font-size:1.5rem;font-weight:700;letter-spacing:-0.03em;line-height:1;color:${color}">${value}</div>
      <div style="font-size:0.65rem;color:${c.muted};margin-top:6px;letter-spacing:0.1em;text-transform:uppercase">${label}</div>
    </div>`;
}

function chipTitle(last, c) {
  if (!last) return 'CPU Usage: waiting for first sample';
  const cores = last.cores.map((p) => p.toFixed(0)).join('/');
  return `CPU ${last.cpu.toFixed(0)}%   cores ${cores}%\nloadavg ${last.loadavg.map((n) => n.toFixed(2)).join(' / ')}\nmem ${last.mem.pct.toFixed(0)}% of ${(last.mem.total / 2 ** 30).toFixed(1)} GB`;
}

function renderChip() {
  const c = colors();
  const last = state.history[state.history.length - 1];
  const chip = state.hud;
  chip.title = chipTitle(last, c);
  chip.style.background = c.bg;
  chip.style.borderColor = lastErrorColor(c);
  if (!last) {
    chip.innerHTML = `<span style="color:${c.muted};font-size:0.65rem">cpu…</span>`;
    return;
  }
  chip.innerHTML = `
    <span style="font-weight:700;font-size:0.72rem;color:${pctColor(last.cpu, c)}">${last.cpu.toFixed(0)}%</span>
    <span style="margin:0 4px;color:${c.border}">│</span>
    <span style="font-weight:700;font-size:0.72rem;color:${pctColor(last.mem.pct, c)}">${last.mem.pct.toFixed(0)}%</span>
    ${state.expanded ? `
      <div style="position:absolute;bottom:calc(100% + 8px);right:0;background:${c.bg};border:1px solid ${c.border};border-radius:8px;padding:12px 14px;min-width:210px;box-shadow:0 4px 16px rgba(0,0,0,.25)">
        <div style="font-size:0.58rem;letter-spacing:0.1em;color:${c.muted};text-transform:uppercase;margin-bottom:6px">cpu (${last.cores.length} cores · 3s refresh)</div>
        ${barHtml('all', last.cpu, c)}
        ${last.cores.map((p, i) => barHtml(`c${i}`, p, c)).join('')}
        <div style="font-size:0.58rem;letter-spacing:0.1em;color:${c.muted};text-transform:uppercase;margin:8px 0 4px">memory</div>
        ${barHtml('used', last.mem.pct, c)}
        <div style="font-size:0.58rem;letter-spacing:0.1em;color:${c.muted};text-transform:uppercase;margin:8px 0 4px">loadavg</div>
        <div style="font-size:0.65rem;color:${c.text}">${last.loadavg.map((n) => n.toFixed(2)).join(' / ')}</div>
      </div>` : ''}`;
  if (state.expanded) {
    chip.style.zIndex = '9999';
  }
}

function lastErrorColor(c) {
  return state.lastError ? c.high : c.border;
}

function startPoller(api) {
  if (state.poller) return; // already running from an earlier mount
  async function poll() {
    try {
      const s = await api.rpc('GET', '/sample');
      state.lastError = null;
      state.history.push(s);
      if (state.history.length > HISTORY) state.history.shift();
    } catch (err) {
      // keep polling — a transient rpc failure shouldn't kill the chip
      state.lastError = err.message;
    }
    renderChip();
    if (state.renderTab) state.renderTab();
  }
  poll();
  state.poller = setInterval(poll, INTERVAL_MS);
}

function ensureChip() {
  if (state.hud) return;
  const chip = document.createElement('div');
  chip.id = 'cpu-usage-chip';
  Object.assign(chip.style, {
    position: 'fixed',
    right: '14px',
    bottom: '14px',
    zIndex: '9998',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '7px 12px',
    borderRadius: '999px',
    border: `1px solid #e4e2ea`,
    fontFamily: "ui-monospace,'JetBrains Mono',monospace",
    cursor: 'default',
    pointerEvents: 'auto',
    whiteSpace: 'nowrap',
  });
  chip.addEventListener('click', () => {
    state.expanded = !state.expanded;
    chip.style.zIndex = state.expanded ? '9999' : '9998';
    renderChip();
  });
  document.body.appendChild(chip);
  state.hud = chip;
}

// ── Tab: detailed view + the activator ──────────────────────────────────

export function mount(container, api) {
  state.theme = api.context.theme === 'dark' ? 'dark' : 'light';

  ensureChip();
  startPoller(api);

  const unsub = api.onContextChange((ctx) => {
    state.theme = ctx.theme === 'dark' ? 'dark' : 'light';
    renderChip();
    renderTab();
  });
  container._cpuUnsub = () => { unsub?.(); delete container._cpuUnsub; };

  const root = document.createElement('div');
  container.appendChild(root);

  function renderTab() {
    const c = colors();
    root.style.cssText = `height:100%;overflow-y:auto;box-sizing:border-box;padding:20px;background:${c.bg};color:${c.text};font-family:ui-monospace,'JetBrains Mono',monospace;font-size:0.85rem`;
    const last = state.history[state.history.length - 1];
    root.innerHTML = `
      <div style="font-size:1rem;font-weight:700;margin-bottom:6px">CPU Usage</div>
      <div style="font-size:0.72rem;color:${c.muted};margin-bottom:16px">
        indicator is pinned to the page (bottom-right) and keeps running while
        you use other tabs. Open this tab once per page load to start it.
      </div>
      ${state.lastError ? `<div style="color:${c.high};font-size:0.75rem;margin-bottom:10px">rpc: ${state.lastError}</div>` : ''}
      ${!last ? `<div style="color:${c.muted}">waiting for first sample…</div>` : `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px">
        ${statCard('cpu', `${last.cpu.toFixed(0)}%`, pctColor(last.cpu, c), c)}
        ${statCard('memory', `${last.mem.pct.toFixed(0)}%`, pctColor(last.mem.pct, c), c)}
        ${statCard('loadavg', last.loadavg.map((n) => n.toFixed(2)).join(' / '), '#8881a8', c)}
      </div>
      <canvas width="600" height="80" style="display:block;width:100%;height:80px;background:${c.surface};border:1px solid ${c.border};border-radius:6px"></canvas>
      <div style="font-size:0.62rem;color:${c.muted};margin-top:10px;letter-spacing:0.12em;text-transform:uppercase">
        cpu history · ${last.cpu.toFixed(0)}% now · peak ${Math.max(...state.history.map((h) => h.cpu)).toFixed(0)}%
      </div>
      <div style="background:${c.surface};border:1px solid ${c.border};border-radius:6px;padding:16px;margin-top:14px">
        <div style="font-size:0.62rem;color:${c.muted};letter-spacing:0.12em;text-transform:uppercase;margin-bottom:10px">
          ${last.cores.length} cores · 3s refresh
        </div>
        ${last.cores.map((p, i) => `
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
            <div style="width:42px;font-size:0.68rem;color:${c.muted};flex-shrink:0">cpu${i}</div>
            <div style="flex:1;height:5px;background:${c.border};border-radius:2px;overflow:hidden">
              <div style="height:100%;width:${p.toFixed(0)}%;background:${pctColor(p, c)};border-radius:2px;transition:width .5s ease"></div>
            </div>
            <div style="width:34px;font-size:0.68rem;color:${c.muted};text-align:right;flex-shrink:0">${p.toFixed(0)}%</div>
          </div>`).join('')}
        <div style="font-size:0.62rem;color:${c.muted};letter-spacing:0.12em;text-transform:uppercase;margin:10px 0 6px">memory</div>
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1;height:5px;background:${c.border};border-radius:2px;overflow:hidden">
            <div style="height:100%;width:${last.mem.pct.toFixed(0)}%;background:${pctColor(last.mem.pct, c)};border-radius:2px;transition:width .5s ease"></div>
          </div>
          <div style="width:90px;font-size:0.68rem;color:${c.muted};text-align:right;flex-shrink:0">
            ${(last.mem.used / 2 ** 30).toFixed(1)} / ${(last.mem.total / 2 ** 30).toFixed(1)} GB
          </div>
        </div>
      </div>`}`;
    drawSpark(root.querySelector('canvas'), c);
  }

  state.renderTab = renderTab;
  renderTab();
}

function drawSpark(canvas, c) {
  if (!canvas) return;
  function draw() {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (state.history.length < 2) return;

    ctx.strokeStyle = c.border;
    ctx.beginPath();
    for (const y of [0, h / 2, h - 1]) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    const xs = (i) => (i / (state.history.length - 1)) * (w - 2) + 1;
    const ys = (v) => h - 2 - (v / 100) * (h - 4);

    ctx.beginPath();
    state.history.forEach((s, i) => (i ? ctx.lineTo(xs(i), ys(s.cpu)) : ctx.moveTo(xs(0), ys(s.cpu))));
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.lineTo(xs(state.history.length - 1), h - 2);
    ctx.lineTo(xs(0), h - 2);
    ctx.closePath();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = c.accent;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  draw();
  // note: only redrawn while the tab is mounted; open the tab for history
}

export function unmount(container) {
  // Intentionally NOT stopping the poller: the pinned chip keeps updating.
  state.renderTab = null;
  container._cpuUnsub?.();
  container.innerHTML = '';
}
