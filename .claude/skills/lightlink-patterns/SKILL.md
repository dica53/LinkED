---
name: lightlink-patterns
description: Create or edit LightLink LED patterns across showcontrol and the Rust WLED runtime. Use when adding a new LED pattern, changing an existing pattern's behavior, exposing pattern controls in the manual override UI or song segment editor, or changing pattern config fields. If config fields/types change, also use the migrate-configs skill.
---

# lightlink-patterns

Use this skill when creating or editing a LightLink LED pattern. Patterns often have two implementations that must stay in sync: the TypeScript preview/config model in `showcontrol` and the live Rust WLED renderer in `rekordbox_stream`.

## First Checks

Before editing, identify which path the requested change affects:
- `showcontrol/src/core/patterns/` for TypeScript pattern preview/pure pattern behavior.
- `rekordbox_stream/src/outputmodules/wled.rs` for real LED output.
- `showcontrol/src/pages/wled/patternMeta.ts` for manual override controls and pattern list metadata.
- `showcontrol/src/pages/songs/components/SegmentInspector.tsx` and `AddInGapDialog.tsx` for song segment editor controls.
- `showcontrol/src/effects/effectTypes.ts` and `showcontrol/src/types/` for config shape/type support.

Do not assume the UI wiring means the live LEDs are using the same field. Verify the runtime command/profile field reaches `generate_frame(...)` in Rust.

## Editing An Existing Pattern

1. Find the pattern ID and all call sites.
   Search for the exact pattern ID in both projects, for example `splitExpand`, `alternating`, or `pixelBlocksChase`.

2. Update TypeScript behavior when preview/editor output is involved.
   The pure pattern lives in `showcontrol/src/core/patterns/<pattern>.ts` and is registered in `showcontrol/src/core/patterns/index.ts`.

3. Update live Rust behavior when real LED output should change.
   The live renderer is usually in `generate_frame(...)` inside `rekordbox_stream/src/outputmodules/wled.rs`. Confirm the correct state field is used in the target `PatternId` match arm.

4. Update controls and metadata.
   Manual override and song editor controls are driven by `EffectUIConfig`:
   - `showcontrol/src/pages/wled/patternMeta.ts` controls the WLED/manual override pattern panel.
   - `showcontrol/src/ui/effectControlConfig.ts` controls shared/editor config visibility.
   - `showReverse`, `showSegmentSize`, `showSpacerSize`, and related flags must be enabled for controls to appear.

5. Verify saved/runtime payloads include new fields.
   For song-follow runtime, check `showcontrol/electron/bridge/songRuntime.ts` and `rekordbox_stream/src/song_follow.rs`. For manual override commands, check `showcontrol/src/stores/wledControlStore.ts`, `showcontrol/src/realtime/wsClient.ts`, and `WledCommand` in Rust.

## Creating A New Pattern

Use the smallest complete set of changes:
- Add the pattern ID to TypeScript unions, including `PatternId`/`SongPatternId` locations in `showcontrol/src/stores/wledControlStore.ts`, `showcontrol/src/types/electron.d.ts`, `showcontrol/src/types/index.ts`, and `showcontrol/electron/db/songConfigStore.ts` when applicable.
- Add an effect config interface in `showcontrol/src/effects/effectTypes.ts` and include it in `EffectConfig`.
- Add defaults in `EFFECT_DEFAULTS`, `EFFECT_TYPE_DEFAULTS`, or the nearby defaults map used by the pattern.
- Add `showcontrol/src/core/patterns/<pattern>.ts` and register/export it in `showcontrol/src/core/patterns/index.ts`.
- Add metadata in `showcontrol/src/pages/wled/patternMeta.ts` with name, details, and the correct `uiConfig` flags.
- Add shared UI config in `showcontrol/src/ui/effectControlConfig.ts` if the pattern appears in strip/song editor contexts.
- Add Rust enum support in `PatternId::from_str` and `PatternId::as_str` in `rekordbox_stream/src/outputmodules/wled.rs`.
- Add the live renderer match arm in `generate_frame(...)`.

Prefer reusing existing control fields (`speed`, `intensity`, `reverse`, `segmentSize`, `spacerSize`, `decayMs`, `minBrightness`, `maxBrightness`) before introducing new names.

## Config Changes And Migrations

If a pattern config type or field is added, removed, renamed, merged, or split, also use the `migrate-configs` skill.

Common migration triggers:
- Renaming a pattern ID such as `pixelBlocks` to `pixelBlocksChase`.
- Renaming a field such as `alternatingBlockSize` to `segmentSize`.
- Removing a legacy field from command/state/config payloads.
- Splitting one pattern into multiple patterns or merging two patterns.

Migration rule:
- Write and run a one-off migration only for persisted config files that can contain the old shape.
- After it runs and the user confirms, delete the one-off script unless asked to keep it.
- Do not add backward-compatibility plumbing unless persisted data, external consumers, or the user explicitly require it.

## Verification

Run the relevant checks after edits:
- `npm run typecheck` in `showcontrol` for TypeScript/UI/config changes.
- `cargo check` in `rekordbox_stream` for Rust runtime changes.

For behavior changes, reason through both paths:
- TypeScript preview/editor: does the pure pattern use the new field?
- Manual override: does `wledControlStore` send the field and does Rust parse it?
- Song follow: does `songRuntime.ts` emit the field and does Rust apply it before rendering?
- Real LEDs: does the target `PatternId` match arm in `generate_frame(...)` use the field actually being controlled?

## Pitfalls

- A control can be visible in the UI but have no live effect if Rust still reads a legacy field.
- `segmentSize`/`spacerSize` are shared controls; make sure their meaning is documented per pattern where it differs.
- Remove obsolete state fields completely once the migration path is complete; otherwise future work may accidentally use the wrong field.
- Keep pattern changes minimal and avoid adding aliases/backcompat fields without a concrete persisted-data need.
