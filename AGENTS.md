# Working on Branchwise

- Start at `src/main.ts`. It is the only runtime module importing Obsidian. Keep the view independent of the native graph. Use public Vault and MetadataCache APIs, keep notes read-only and open only existing Markdown files.
- `src/model.ts` builds the path tree and directed counts. `src/layout.ts` owns world coordinates. Zoom and pan change only the camera. `src/paint.ts`, `src/routes.ts` and `src/relations.ts` render the graph. `src/ui.ts` manages state and cleanup. Keep styles scoped to `.bf-map` and its container.
- Use only `sample-vault/` and generated fixtures in tests. Never inspect live vaults, copy private notes into fixtures, change another plugin, or commit credentials, browser profiles, local paths, `lab/`, `node_modules/` or generated release files.
- Run `npm ci --ignore-scripts`, `npm run build`, `npm test`, `npm run package` and `npm run verify`. Set `CHROMIUM_PATH` to a local Chrome/Chromium executable for `npm run test:zip`. Include `-- --stress` for large-graph changes.
- The browser suite injects synthetic resolved links. Report real Obsidian and device evidence separately. Update `docs/platforms.json` only with evidence. Run `node tools/check-docs.mjs --write` and keep both READMEs aligned.
- Release preparation is local. Keep manifest, versions, lockfile and changelog consistent. Test the exact ZIP, record its SHA-256 and leave publishing to a maintainer. The CI job is read-only.
