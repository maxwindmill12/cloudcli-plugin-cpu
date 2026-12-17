# cloudcli-plugin-cpu

CPU Usage plugin for CloudCLI (`@cloudcli-ai/cloudcli`): a sidebar tab showing
live CPU, load average and memory of the host, with a sparkline history and
per-core bars.

Kept deliberately light:

- backend (`server.js`) is spawned by the host as the plugin's server process;
  it only reads `/proc/stat`, `/proc/meminfo` and `/proc/loadavg` — once a
  second to keep a fresh previous sample, once per HTTP request when the tab
  polls it. No timers beyond that, no dependencies.
- frontend (`index.js`) polls every 3 s but only while the tab is mounted, and
  skips rendering while the browser tab is hidden.

Plain JavaScript ES modules — no build step, no npm packages.

## Install

In CloudCLI: **Settings → Plugins → add from git** with the path of this repo,
or:

```bash
git clone /home/yavcdev/cloudcli-plugin-cpu ~/.claude-code-ui/plugins/cpu-usage
```

then **Settings → Plugins → CPU Usage → enable**.

## Update

```bash
cd ~/.claude-code-ui/plugins/cpu-usage && git pull
```
