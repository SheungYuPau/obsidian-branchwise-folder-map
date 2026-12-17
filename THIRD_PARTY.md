# Third-party notices

Branchwise code, original icons, documentation and synthetic notes use the [MIT license](LICENSE). The distribution contains its own JavaScript, CSS and manifest. It imports `obsidian` from the running application. It contains no Obsidian application binary, private graph code, third-party font, browser executable or test vault.

## Host and build tools

| Component | Use | License |
| --- | --- | --- |
| [Obsidian API](https://github.com/obsidianmd/obsidian-api) 1.7.2 and 1.16.0 | Development declarations, with the older version aliased as `obsidian-min`. No declarations ship in the plugin. | [MIT](https://github.com/obsidianmd/obsidian-api/blob/master/LICENSE.md), Copyright 2022 Dynalist Inc. |
| [esbuild](https://github.com/evanw/esbuild) 0.28.2 and its platform binaries | Build-time bundler. Generated CommonJS helpers carry credit in the runtime banner. | [MIT](https://github.com/evanw/esbuild/blob/master/LICENSE.md), Copyright (c) 2020 Evan Wallace |
| [TypeScript](https://github.com/microsoft/TypeScript) 5.9.3 | Type checking | [Apache-2.0](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt) |
| [Playwright Core](https://github.com/microsoft/playwright) 1.60.0 | Browser tests using a locally supplied Chromium executable | [Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE) |

The [npm lockfile](package-lock.json) records exact versions, integrity hashes and licenses of all direct and transitive development dependencies. CodeMirror packages, their types, Moment, crelt, style-mod, w3c-keyname and the remaining type and text-processing dependencies are MIT-licensed build inputs. Installed dependency trees are excluded from both archives.

The MIT permission and warranty terms in [LICENSE](LICENSE) also apply to the credited MIT helpers. Retain the notices when redistributing. The MIT license covers the plugin independently of the Obsidian application, which has its [own terms](https://obsidian.md/terms). The application is required to use this plugin. This is an independent project.

## Automation

The verification workflow references [actions/checkout](https://github.com/actions/checkout) and [actions/setup-node](https://github.com/actions/setup-node) by full commit hash. They run on the CI runner. Neither is part of the plugin or source distribution.
