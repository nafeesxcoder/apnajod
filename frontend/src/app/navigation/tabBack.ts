import type { Screen } from './types';

/**
 * The bottom-bar tabs. A tab is a root, the way Instagram treats its tabs: going
 * to one does not stack it on top of the screens already behind it, so Back never
 * walks through the same tab again.
 */
export const tabRootScreens = new Set<Screen>(['home', 'games', 'find', 'chats', 'profile']);

/**
 * The phone's back stack after switching to a tab: Home underneath, so Back goes
 * to Home first and then leaves the app, the same as Instagram.
 */
export function tabBackStack(target: Screen): Screen[] {
  return target === 'home' ? ['home'] : ['home', target];
}
