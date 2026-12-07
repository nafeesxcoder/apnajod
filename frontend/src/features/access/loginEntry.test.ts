import { describe, expect, it } from 'vitest';

import { asksForLogIn } from './loginEntry';

describe('asksForLogIn', () => {
  it('is true for ?login=1, the link the website sends', () => {
    expect(asksForLogIn('?login=1')).toBe(true);
  });

  it('is true when other parameters come first', () => {
    expect(asksForLogIn('?share=abc&login=1')).toBe(true);
  });

  it('is false without the parameter', () => {
    expect(asksForLogIn('')).toBe(false);
    expect(asksForLogIn('?share=abc')).toBe(false);
  });

  it('is false for any other value', () => {
    expect(asksForLogIn('?login=0')).toBe(false);
    expect(asksForLogIn('?login=yes')).toBe(false);
  });
});
