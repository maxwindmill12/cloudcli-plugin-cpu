# cloudcli-plugin-cpu

CPU Usage plugin for CloudCLI (`@cloudcli-ai/cloudcli`): a sidebar tab that
pins an always-visible chip to the page (bottom-right) showing live CPU,
memory and load average of the host — click the chip for per-core bars, open
the tab for a sparkline history.

Kept deliberately light:

- backend (`server.js`) is spawned by the host as the plugin's server process;
  it only reads `/proc/stat`, `/proc/meminfo` and `/proc/loadavg` — once a
  second to keep a fresh previous sample, once per HTTP request when the tab
  polls it. No timers beyond that, no dependencies.
- frontend (`index.js`) polls every 3 s but only while the tab is mounted, and
  skips rendering while the browser tab is hidden.

Plain JavaScript ES modules — no build step, no npm packages.

## Install

In CloudCLI: **Settings → Plugins → add from git** with this repository's URL,
or:

```bash
git clone https://github.com/maxwindmill12/cloudcli-plugin-cpu ~/.claude-code-ui/plugins/cpu-usage
```

then **Settings → Plugins → CPU Usage → enable**.

## Update

```bash
cd ~/.claude-code-ui/plugins/cpu-usage && git pull
```

## Plugin API

Built with the [cloudcli-plugin-starter](https://github.com/cloudcli-ai/cloudcli-plugin-starter)
API: `mount(container, api)` / `unmount(container)`, `api.rpc()` to the
backend in `server.js`, `api.onContextChange()` for theme.

The always-visible chip is a deliberate extension of the official plugin
constraints ("cannot appear outside the tab area"): the tab code appends the
chip to `document.body` and its poller keeps running after the host unmounts
the tab. If a CloudCLI update removes that behavior, the plugin degrades back
to a plain tab.

## License

MIT — see [LICENSE](LICENSE).

