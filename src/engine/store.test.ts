import { describe, expect, it } from 'vitest';
import { buyCourse, emptyProgress, todayXp, dayKey, eraseLearner, listLearners, loadProgress, saveProgress, selectLearner, lastLearner } from './store';
import { audioKey } from '../audio/key';

describe('shop', () => {
  it('starts with 150 coins and can buy a mini-course once', () => {
    const p = emptyProgress();
    expect(p.coins).toBe(150);
    const bought = buyCourse(p, 'mini_x', 60)!;
    expect(bought.coins).toBe(90);
    expect(bought.owned).toContain('mini_x');
    expect(buyCourse(bought, 'mini_x', 60)).toBeNull(); // already owned
  });
  it('refuses when there are not enough coins', () => {
    expect(buyCourse({ ...emptyProgress(), coins: 10 }, 'mini_y', 60)).toBeNull();
  });
});

describe('daily goal', () => {
  it("counts only today's XP", () => {
    const p = { ...emptyProgress(), daily: { day: dayKey(), xp: 30 } };
    expect(todayXp(p)).toBe(30);
    expect(todayXp({ ...p, daily: { day: '2001-01-01', xp: 99 } })).toBe(0);
  });
});

describe('audio keys', () => {
  it('are stable and language-scoped', () => {
    expect(audioKey('sv-SE', 'hund')).toBe(audioKey('sv', ' hund '));
    expect(audioKey('sv-SE', 'hund')).not.toBe(audioKey('pa-IN', 'hund'));
    expect(audioKey('sv', 'hund')).toMatch(/^[0-9a-f]{14}$/);
  });
});

describe('learners (type your name)', () => {
  it('keeps progress per name, migrates old progress to the first name, and erases', () => {
    const mem = new Map<string, string>();
    const ls = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
    // Object.keys(localStorage) must list stored keys
    const proxy = new Proxy(ls, { ownKeys: () => [...mem.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
    (globalThis as unknown as { localStorage: unknown }).localStorage = proxy;

    // progress from before names existed
    saveProgress('pk', { ...emptyProgress(), xp: 42 });
    selectLearner('Johan');
    expect(loadProgress('pk').xp).toBe(42); // inherited
    saveProgress('pk', { ...emptyProgress(), xp: 100 });

    selectLearner('Justine');
    expect(loadProgress('pk').xp).toBe(0); // her own, fresh
    saveProgress('pk', { ...emptyProgress(), xp: 7 });

    selectLearner(' johan ');
    expect(loadProgress('pk').xp).toBe(100);
    expect(listLearners()).toEqual(['Johan', 'Justine']);
    expect(lastLearner()).toBe('Johan');

    eraseLearner('Justine');
    expect(listLearners()).toEqual(['Johan']);
    expect([...mem.keys()].some((k) => k.includes('justine'))).toBe(false);
    delete (globalThis as unknown as { localStorage?: unknown }).localStorage;
  });
});
