---
name: migrate-configs
description: Write and run a one-off Node ESM script to migrate song/strip config JSON files in showcontrol/user_configs/ when effect types are renamed or their config fields change. Trigger when: an effect type name changed, a field was added/removed/renamed, or two effects were merged into one.
---

# migrate-configs

Use this skill to transform `user_configs/*.json` files after an effect type change in `effectTypes.ts`. The workflow is: read the old and new shapes, write a script, run it, verify, delete the script.

## Workflow

### 1. Understand the change
Read `showcontrol/src/effects/effectTypes.ts` to understand:
- What the old type name and fields were
- What the new type name and fields are
- Which field values need to be remapped or set to defaults

### 2. Survey affected configs
Glob `showcontrol/user_configs/*.json`. Read a representative sample to confirm the old field shape appears in practice. Check how many files have matching entries (`grep -r '"type": "oldName"' user_configs/`).

### 3. Write the migration script
Create `showcontrol/scripts/migrate-<short-description>.mjs` as a self-contained ESM script:

```js
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const configsDir = resolve(__dirname, '../user_configs');

function transformValue(value) {
  if (Array.isArray(value)) return value.map(transformValue);
  if (value !== null && typeof value === 'object') {
    if (value.type === 'oldName') {
      // destructure old fields, return new shape
      const { type, oldField, ...rest } = value;
      return { ...rest, type: 'newName', newField: oldField ?? defaultValue };
    }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, transformValue(v)]));
  }
  return value;
}

const files = readdirSync(configsDir).filter(f => f.endsWith('.json'));
let total = 0;
for (const file of files) {
  const path = join(configsDir, file);
  const raw = readFileSync(path, 'utf8');
  const newRaw = JSON.stringify(transformValue(JSON.parse(raw)), null, 2) + '\n';
  if (newRaw !== raw) {
    writeFileSync(path, newRaw, 'utf8');
    const count = (raw.match(/"type":\s*"oldName"/g) ?? []).length;
    console.log(`  ${file}: ${count} entries updated`);
    total += count;
  } else {
    console.log(`  ${file}: no matching entries`);
  }
}
console.log(`\nDone. ${total} entries updated across ${files.length} file(s).`);
```

Rules for the script:
- Recursively walk the full JSON tree — effect objects can be nested at any depth
- Always write `JSON.stringify(..., null, 2) + '\n'` (2-space indent, trailing newline)
- Log per-file change counts before writing, so you can spot-check the output
- Never silently skip files — log every file even if unchanged

### 4. Run and verify
```
node showcontrol/scripts/migrate-<description>.mjs
```

After running, spot-check one updated file (`cat showcontrol/user_configs/<file>.json | grep -A5 newName`). Confirm the output shape matches the new TypeScript interface.

### 5. Clean up
Delete the migration script. If `showcontrol/scripts/` is now empty, remove it too. Commit the updated config files with a message like `migrate: strobe → strobePulse in user_configs`.

## Tips
- Preserve all existing fields that remain valid in the new type — only transform what changed
- If a field is being split (one old field → two new fields), set the secondary field to its documented default
- If a type is being removed with no successor, replace `type: 'old'` with the closest equivalent (e.g. `beatPulse`) and log a warning for each occurrence so the user can review manually
- `user_configs/` is the only directory with config JSON — no need to search elsewhere
