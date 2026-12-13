import { useEffect, useRef } from 'react';

/* The phone's back button (and the browser's) steps back inside the app instead of leaving it.
 * Every screen that can be left registers a handler with useBack; while any is registered, one extra
 * history entry sits on top. Back pops that entry: the newest handler runs, and the entry is put back
 * if a screen is still open. When the last screen closes through the app's own buttons, the entry is
 * removed again, so back from Home leaves the app as usual. */

const stack: { current: () => void }[] = [];
let armed = false; // our extra history entry is on top
let skip = 0; // pops we caused ourselves (removing the entry), not the user
let timer: ReturnType<typeof setTimeout> | null = null;

function sync() {
  timer = null;
  if (typeof window === 'undefined') return;
  if (stack.length && !armed) {
    history.pushState({ inApp: true }, '');
    armed = true;
  } else if (!stack.length && armed) {
    armed = false;
    skip++;
    history.back();
  }
}
const later = () => {
  if (timer === null) timer = setTimeout(sync, 0);
};

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (skip) {
      skip--;
      return;
    }
    armed = false;
    stack[stack.length - 1]?.current();
    later(); // after React has updated: re-arm if a screen is still open
  });
}

/** While `active`, the back button calls `onBack` (the newest active screen wins). */
export function useBack(active: boolean, onBack: () => void) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return;
    const entry = { current: () => ref.current() };
    stack.push(entry);
    later();
    return () => {
      const k = stack.indexOf(entry);
      if (k >= 0) stack.splice(k, 1);
      later();
    };
  }, [active]);
}
