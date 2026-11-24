---
name: audit-public-entry
description: Check a folder’s public entry point and show which outside files use it or reach directly into the folder.
---

# Audit a folder's public entry point

Use this when someone asks which files import a folder through its public entry point, which files reach directly into the folder, or whether a folder can be moved safely as far as its callers are concerned.

1. Take the source folder to scan and the entry file. The scan folder must hold the callers as well as the entry file, for example `src` for the entry `config/index.ts`. The entry file's parent folder is the folder under review. If either value is missing, ask for it.
2. Call `audit_public_entry(root, entry)` once. `root` is relative to the workspace and `entry` is relative to `root`.
3. Give both counts, `bypassCount` and `viaEntryCount`, and list the source locations of each group as file, line, column, the specifier as written and the target file. Report `diagnosticCount` when it is not zero, because those scan warnings mean some imports could not be resolved and are not in the lists. If the tool fails, quote its error code and message and stop.

## What the result means

The lists are structural facts about static imports, type imports, re-exports and imports with a literal path. They are not a correctness, safety or performance claim. Report only what the tool returned. If the tool is not available, say so, and do not describe another command as a tool call.