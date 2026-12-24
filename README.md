# @argabor/caveman-opencode-plugin

Caveman communication mode plugin for [opencode](https://opencode.ai). Adapts [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) into hook-based plugin.

> Fork of [`caveman-opencode-plugin`](https://www.npmjs.com/package/caveman-opencode-plugin) by dantesCode, ported to **OpenCode V2**. Published under the `@argabor` scope.

## Installation

```bash
opencode plugin add @argabor/caveman-opencode-plugin
```

**NPM:** https://www.npmjs.com/package/@argabor/caveman-opencode-plugin

This adds it to your global `opencode.json`. To enable it for one project only, add it to that project's `opencode.json` instead:

```json
{
  "plugins": ["@argabor/caveman-opencode-plugin"]
}
```

Requires OpenCode V2; tested with 2.6.7. Version 0.2.0 was the last release that loads on OpenCode V1.

## Setup

Run the interactive setup script:

```bash
curl -O https://raw.githubusercontent.com/argabor/caveman-opencode-plugin/main/setup.sh
bash setup.sh
```

The script suggests `full` as the default mode. Without a `caveman.json` the mode is `off`.

Or create `caveman.json` manually:

```bash
# Project-level config (recommended)
echo '{"enabled":true,"defaultMode":"full","features":{"caveman":true,"commit":true,"review":true}}' > caveman.json

# Or global config in ~/.config/opencode/
mkdir -p ~/.config/opencode
echo '{"enabled":true,"defaultMode":"full","features":{"caveman":true,"commit":true,"review":true}}' > ~/.config/opencode/caveman.json
```

## Upstream

Behavior mirrors [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) methodology. See [UPSTREAM.md](UPSTREAM.md) for reference and intentional differences.

## Configuration

`caveman.json` example:

```json
{
  "enabled": true,
  "defaultMode": "full",
  "features": {
    "caveman": true,
    "commit": true,
    "review": true
  }
}
```

- `enabled` — master switch
- `defaultMode` — mode for sessions where you have not chosen one (`lite`, `full`, `ultra`, `wenyan-lite`, `wenyan-full`, `wenyan-ultra`, `off`). Without a `caveman.json` it is `off`.
- `features` — toggle individual features; commands of a disabled feature are not registered:
  - `caveman` — enable caveman communication mode
  - `commit` — enable `/caveman-commit` command
  - `review` — enable `/caveman-review` command

### Config file locations

Plugin looks for `caveman.json` in this order:

1. `./caveman.json` (the directory OpenCode runs in, otherwise the repository root)
2. `$XDG_CONFIG_HOME/opencode/caveman.json` (global, defaults to `~/.config/opencode/caveman.json`)

Both files are merged per key, so a global `defaultMode` is kept unless the project file sets its own. The project file takes precedence over global for the keys it contains. Changes apply immediately, except that turning on a command that was off at startup needs `/reload`.

## Commands

| Command | Description |
|---------|-------------|
| `/caveman [mode]` | Switch caveman mode, or show the current one. `/caveman-mode` is an alias. |
| `/caveman-commit [diff or hint]` | Write a Conventional Commits message. Without a diff it looks at the staged or uncommitted changes (Git or SVN). |
| `/caveman-review [code, path or hint]` | Review code with one line per finding. Without arguments it reviews the uncommitted changes. |

For commit and review, your message contains only what you typed, for example `/caveman-commit fix login redirect`; the instructions go to the model separately. OpenCode marks the message with a small skill badge. Switching mode shows a one-line confirmation and does not start a model turn; the mode lasts for the session, even across restarts. Starting a prompt with "stop caveman" or "normal mode" also turns it off.

The commit instructions tell the model not to hard-wrap: each paragraph and bullet stays on one line, however long.

## Modes

| Mode | Description |
|------|-------------|
| `lite` | Light compression: no filler, but full sentences |
| `full` | Full caveman rules |
| `ultra` | Maximum brevity |
| `wenyan-lite` | Lite in classical Chinese style |
| `wenyan-full` | Full classical Chinese style |
| `wenyan-ultra` | Ultra classical Chinese style |
| `off` / `normal` / `stop` | Disable caveman |

## Companion Plugin

For context compression, pair with [@tarquinen/opencode-dcp](https://github.com/Opencode-DCP/opencode-dynamic-context-pruning).

## License

MIT
