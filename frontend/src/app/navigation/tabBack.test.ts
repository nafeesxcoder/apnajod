import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tabBackStack, tabRootScreens } from './tabBack';

const read = (path: string) => readFileSync(path, 'utf8');

describe('bottom-bar tabs are roots', () => {
  it('lists the same five tabs the bar shows', () => {
    const bar = read('src/components/navigation/BottomNav.tsx');
    const destinations = [...bar.matchAll(/screen: "(\w+)"/g)].map((match) => match[1]);
    expect(new Set(destinations)).toEqual(new Set(tabRootScreens));
  });

  it('a tab sits on Home, so Back goes Home and then leaves the app', () => {
    expect(tabBackStack('home')).toEqual(['home']);
    expect(tabBackStack('chats')).toEqual(['home', 'chats']);
    expect(tabBackStack('find')).toEqual(['home', 'find']);
  });

  it('switching tabs never repeats a tab in the back stack', () => {
    // Home -> Search -> Home -> Search -> Chats -> Home, the order that used to repeat.
    let stack = tabBackStack('home');
    for (const tab of ['find', 'home', 'find', 'chats', 'home'] as const) stack = tabBackStack(tab);
    expect(stack).toEqual(['home']);
    expect(new Set(stack).size).toBe(stack.length);
  });
});

describe('MilaanApp uses the tab stack on the phone', () => {
  const app = read('src/app/MilaanApp.tsx');

  it('navigateTo resets the back stack when a tab is chosen', () => {
    expect(app).toContain('tabRootScreens.has(target)');
    expect(app).toContain('nativeBackRef.current = tabBackStack(target)');
  });

  it('the back-stack effect leaves a tab switch alone, since navigateTo already set it', () => {
    expect(app).toContain('if (tabSwitchRef.current) {');
  });
});
