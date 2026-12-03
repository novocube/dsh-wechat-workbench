# Bundled writing skill

The plugin includes `skills/humanizer-zh/SKILL.md` from
[op7418/Humanizer-zh](https://github.com/op7418/Humanizer-zh), pinned to
`f4518a8eab97b8bfebc66a89d34320a89bef6930` (2026-09-23).
The upstream skill is included unchanged. Copyright (c) 2026 歸藏.
Its full MIT license is included at `skills/humanizer-zh/LICENSE`.
The MIT notice for the credited upstream Humanizer is also retained at
`skills/humanizer-zh/LICENSE.upstream-humanizer` (Copyright 2025 Siqi Chen).

The skill credits [blader/humanizer](https://github.com/blader/humanizer),
[Humanizer-zh PR 39](https://github.com/op7418/Humanizer-zh/pull/39),
[hardikpandya/stop-slop](https://github.com/hardikpandya/stop-slop), and
Wikipedia's writing observations. These references are retained in the skill.
The workbench adds its own structured-output adapter and preservation checks.
It does not claim endorsement by the upstream authors or authorship detection.

Selection for Chinese WeChat articles:

| Project | License reviewed | Assessment |
| --- | --- | --- |
| [lieflat-less-ai-tone](https://github.com/larashero3-dotcom/lieflat-less-ai-tone/blob/fe77df00a27cf94428632ad449a4aecdcb83db41/LICENSE) | CC BY-NC 4.0 | Public license restricts commercial use; not bundled. |
| [blader/humanizer](https://github.com/blader/humanizer/blob/main/LICENSE) | MIT | Useful upstream, predominantly English teaching examples; Chinese adaptation preferable here. |
| [op7418/Humanizer-zh](https://github.com/op7418/Humanizer-zh/blob/f4518a8eab97b8bfebc66a89d34320a89bef6930/LICENSE) | MIT | Selected: Chinese examples, 31 contextual checks, explicit factual and register preservation, no extra runtime dependencies. |

This is a source/license and integration-fit assessment, not an empirical
ranking of editing quality. Actual Chinese article editing is checked using
the configured model; users still review the resulting facts and wording.

# Vendored domain spec builders (W53)

`src/domain-spec.js` contains a verbatim copy of the two declarative spec
builders `domainTable` and `defineDomain` from
`@deepseek-ai/dsh-storage-domain` `0.2.2-rc.5` (`src/spec.ts`, MIT License,
Copyright (c) 2026 DeepSeek), plus the `UNIT_NAME_RE` pattern from
`@deepseek-ai/dsh-storage` `0.2.2-rc.5`.

Only the declaration-time validation is vendored. The domain runtime
(`open`, tables, events, file layout) is not duplicated: it remains the
native DSH service injected as `ctx.storageDomain`. The vendored copy exists
so the host bundle has zero runtime npm dependencies and installs of this
package survive dependency pruning under any install method.
Behavioral equivalence with the pinned upstream version is enforced by
`test/domain-spec.test.js`; the file must be re-synced if the pinned
`@deepseek-ai/dsh-storage-domain` version changes.

# Bundled YAML parser (W55)

`dist/host.js` inlines [yaml](https://github.com/eemeli/yaml) `2.9.1`
(eemeli/yaml, ISC License) as a build-time devDependency, bundled by esbuild
with no runtime `node_modules` left behind. It is used only by
`src/dsh-default.js` to read the local DSH profile's `cordis.yml` /
`cordis.patch.yml` and resolve the model DSH itself is configured with; no
user-entered URL or text is parsed with it, and it never leaves the host
process. The client bundle does not include it.
