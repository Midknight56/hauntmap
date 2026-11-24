# Public entry audit power

A Kiro power in the Agent Plugins format. It gives Kiro one tool, `audit_public_entry`, from `packages/hauntmap-mcp`, and one skill, `audit-public-entry`. Before you move a file, it tells you which callers reach directly into a folder and which use the folder's public entry point, the file other folders are meant to import.

The tool takes `root`, a folder relative to the workspace, and `entry`, a file relative to `root`. The parent folder of the entry file is the folder under review. The tool returns `bypasses` and `viaEntry` (each row has `from`, `line`, `column`, `specifier` and `to`), their counts `bypassCount` and `viaEntryCount`, and `diagnosticCount`, the number of warnings from the scan. An import of a file in a folder with a similar name, such as `config-old` next to `config`, is not counted.

The power does not carry the server. It starts the server file that your clone of this repository builds. It runs offline with Node and local files, and needs no account or key.

## What it needs

1. Node 24 or later.
2. A clone of this repository, with `pnpm install` and `pnpm build:mcp` run once. That writes `packages/hauntmap-mcp/dist/public-entry-audit.js`.
3. Two environment variables, set before you start Kiro:
   `HAUNTMAP_AUDIT_DIST` is the full path of `packages/hauntmap-mcp/dist/public-entry-audit.js` in your clone.
   `HAUNTMAP_WORKSPACE` is the full path of the folder you work in. The tool reads only folders inside it.

Kiro copies an installed power to its own folder and starts its server there, so the server cannot find your clone or your project on its own. That is why the two variables exist. If either is missing, the server prints a message that names both and stops.

## Install

From the root of your clone, in PowerShell:

```powershell
pnpm install
pnpm build:mcp
$env:HAUNTMAP_AUDIT_DIST = (Resolve-Path packages/hauntmap-mcp/dist/public-entry-audit.js).Path
$env:HAUNTMAP_WORKSPACE = (Get-Location).Path
kiro-cli powers install power/public-entry-audit
```

## Use

Ask in plain words, for example: `Run a public entry audit on the folder src. Use config/index.ts as the public entry point.` In a headless session, name the trusted tools: `--trust-tools="kiro_powers,@public-entry-audit"`.

## Uninstall

```powershell
kiro-cli powers uninstall public-entry-audit
```

## Limits

The result is a structural fact about static imports in the files the scan could read. It is not a correctness, safety or performance claim. The tool never runs the analyzed code.