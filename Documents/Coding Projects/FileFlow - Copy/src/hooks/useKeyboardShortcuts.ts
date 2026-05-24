import { useEffect, useMemo } from 'react';

export type ShortcutHandler = (event: KeyboardEvent) => void | boolean;

export type ShortcutMap = Record<string, ShortcutHandler>;

type UseKeyboardShortcutsOptions = {
  enabled?: boolean;
  disableInEditable?: boolean;
};

const ALIAS_MAP: Record<string, string> = {
  cmd: 'meta',
  command: 'meta',
  control: 'ctrl',
  option: 'alt',
  esc: 'escape',
  plus: '+',
  question: '?',
  slash: '/',
  spacebar: 'space',
  ' ': 'space',
};

const MODIFIER_ORDER = ['ctrl', 'meta', 'alt', 'shift'] as const;

function normalizeKeyToken(value: string): string {
  const trimmed = value.trim().toLowerCase();
  return ALIAS_MAP[trimmed] || trimmed;
}

function normalizeShortcutCombo(combo: string): string {
  if (!combo.trim()) {
    return '';
  }

  const tokens = combo
    .split('+')
    .map((token) => normalizeKeyToken(token))
    .filter(Boolean);

  const modifierSet = new Set<string>();
  const keyTokens: string[] = [];

  for (const token of tokens) {
    if ((MODIFIER_ORDER as readonly string[]).includes(token)) {
      modifierSet.add(token);
      continue;
    }
    keyTokens.push(token);
  }

  const orderedModifiers = MODIFIER_ORDER.filter((token) => modifierSet.has(token));
  return [...orderedModifiers, ...keyTokens].join('+');
}

function normalizeEventKey(event: KeyboardEvent): string {
  const key = normalizeKeyToken(String(event.key || ''));
  if (key === ' ') {
    return 'space';
  }

  if (key === 'spacebar') {
    return 'space';
  }

  return key;
}

function eventToCombo(event: KeyboardEvent): string {
  const tokens: string[] = [];

  if (event.ctrlKey) {
    tokens.push('ctrl');
  }

  if (event.metaKey) {
    tokens.push('meta');
  }

  if (event.altKey) {
    tokens.push('alt');
  }

  if (event.shiftKey) {
    tokens.push('shift');
  }

  const key = normalizeEventKey(event);
  if (key) {
    tokens.push(key);
  }

  return normalizeShortcutCombo(tokens.join('+'));
}

export function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }

  const element = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };

  const tagName = element.tagName?.toLowerCase();
  if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') {
    return true;
  }

  if (element.isContentEditable) {
    return true;
  }

  return Boolean(element.closest?.('[contenteditable="true"]'));
}

export function useKeyboardShortcuts(
  shortcuts: ShortcutMap,
  options: UseKeyboardShortcutsOptions = {}
): void {
  const { enabled = true, disableInEditable = true } = options;

  const normalizedShortcuts = useMemo(() => {
    const map = new Map<string, ShortcutHandler>();

    for (const [combo, handler] of Object.entries(shortcuts)) {
      const normalizedCombo = normalizeShortcutCombo(combo);
      if (normalizedCombo) {
        map.set(normalizedCombo, handler);
      }
    }

    return map;
  }, [shortcuts]);

  useEffect(() => {
    if (!enabled || typeof globalThis === 'undefined' || !globalThis.addEventListener) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (disableInEditable && isEditableShortcutTarget(event.target)) {
        return;
      }

      const combo = eventToCombo(event);
      const handler = normalizedShortcuts.get(combo);

      if (!handler) {
        return;
      }

      const result = handler(event);
      if (result !== false) {
        event.preventDefault();
      }
    };

    globalThis.addEventListener('keydown', onKeyDown);

    return () => {
      globalThis.removeEventListener?.('keydown', onKeyDown);
    };
  }, [disableInEditable, enabled, normalizedShortcuts]);
}
