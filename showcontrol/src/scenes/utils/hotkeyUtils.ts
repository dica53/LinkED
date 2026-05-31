import { HotkeyBinding } from '../../types/scene';

/**
 * Convert a keyboard event to a normalized hotkey binding
 */
export function eventToHotkey(e: KeyboardEvent): HotkeyBinding {
  return {
    key: e.code,
    ctrlKey: e.ctrlKey,
    altKey: e.altKey,
    shiftKey: e.shiftKey,
    metaKey: e.metaKey,
  };
}

/**
 * Format hotkey for display (e.g., "Ctrl+Shift+A")
 */
export function formatHotkey(hotkey: HotkeyBinding): string {
  const parts: string[] = [];

  if (hotkey.ctrlKey) parts.push('Ctrl');
  if (hotkey.altKey) parts.push('Alt');
  if (hotkey.shiftKey) parts.push('Shift');
  if (hotkey.metaKey) parts.push('Cmd');

  // Format key name
  let keyName = hotkey.key
    .replace('Key', '')
    .replace('Digit', '')
    .replace('Numpad', 'Num')
    .replace('Arrow', '');

  // Handle special keys
  const specialKeys: Record<string, string> = {
    Space: 'Space',
    Enter: 'Enter',
    Escape: 'Esc',
    Backspace: 'Backspace',
    Tab: 'Tab',
    Delete: 'Del',
    Insert: 'Ins',
    Home: 'Home',
    End: 'End',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
    Up: 'Up',
    Down: 'Down',
    Left: 'Left',
    Right: 'Right',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
  };

  const specialKey = specialKeys[keyName];
  if (specialKey) {
    keyName = specialKey;
  }

  parts.push(keyName);

  return parts.join('+');
}

/**
 * Check if two hotkeys are equivalent
 */
export function hotkeysEqual(a: HotkeyBinding, b: HotkeyBinding): boolean {
  return (
    a.key === b.key &&
    a.ctrlKey === b.ctrlKey &&
    a.altKey === b.altKey &&
    a.shiftKey === b.shiftKey &&
    a.metaKey === b.metaKey
  );
}

/**
 * Reserved hotkeys that shouldn't be used for scenes
 */
const RESERVED_HOTKEYS: Partial<HotkeyBinding>[] = [
  { key: 'KeyS', ctrlKey: true },
  { key: 'KeyO', ctrlKey: true },
  { key: 'KeyZ', ctrlKey: true },
  { key: 'KeyY', ctrlKey: true },
  { key: 'KeyA', ctrlKey: true },
  { key: 'KeyC', ctrlKey: true },
  { key: 'KeyV', ctrlKey: true },
  { key: 'KeyX', ctrlKey: true },
  { key: 'KeyR', ctrlKey: true },
  { key: 'KeyW', ctrlKey: true },
  { key: 'KeyT', ctrlKey: true },
  { key: 'KeyN', ctrlKey: true },
  { key: 'F5' },
  { key: 'F11' },
  { key: 'F12' },
];

/**
 * Check if a hotkey conflicts with system shortcuts
 */
export function isReservedHotkey(hotkey: HotkeyBinding): boolean {
  return RESERVED_HOTKEYS.some((r) => {
    if (r.key !== hotkey.key) return false;
    if (r.ctrlKey !== undefined && r.ctrlKey !== hotkey.ctrlKey) return false;
    if (r.altKey !== undefined && r.altKey !== hotkey.altKey) return false;
    if (r.shiftKey !== undefined && r.shiftKey !== hotkey.shiftKey) return false;
    if (r.metaKey !== undefined && r.metaKey !== hotkey.metaKey) return false;
    return true;
  });
}

/**
 * Check if a key is a modifier key itself (shouldn't be used alone)
 */
export function isModifierKey(code: string): boolean {
  return (
    code === 'ControlLeft' ||
    code === 'ControlRight' ||
    code === 'ShiftLeft' ||
    code === 'ShiftRight' ||
    code === 'AltLeft' ||
    code === 'AltRight' ||
    code === 'MetaLeft' ||
    code === 'MetaRight'
  );
}
