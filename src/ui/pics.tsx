import type { ReactElement, ReactNode } from 'react';
import { picName } from '../content/pic';

/**
 * v0.17: small drawings for words an emoji can't explain (greeting an elder, "I'm full",
 * "I can't hear you"). One style: 64×64, rounded 3px outlines, flat fills from theme tokens
 * (--pic-*), so they follow light and dark mode. A lexeme uses one with `"visual": "pic:<name>"`.
 */

type Hair = 'g' | 'k' | 'n'; // gray (elder), dark, none
const Person = ({ x, y, r = 7, hair = 'k', body = 'b', w = 13, h = 20 }: { x: number; y: number; r?: number; hair?: Hair; body?: string; w?: number; h?: number }) => (
  <>
    <path className={`${body} ln`} d={`M${x - w / 2} ${y + r + h} v-${h * 0.55} a${w / 2} ${w / 2} 0 0 1 ${w} 0 v${h * 0.55}`} />
    <circle className="sk ln" cx={x} cy={y} r={r} />
    {hair !== 'n' && <path className={hair} d={`M${x - r} ${y - 1} a${r} ${r} 0 0 1 ${2 * r} 0 q-${r} -${r * 0.5} -${2 * r} 0z`} />}
  </>
);
const Bubble = ({ x, y, w, h, children, left }: { x: number; y: number; w: number; h: number; children?: ReactNode; left?: boolean }) => (
  <>
    <rect className="w ln" x={x} y={y} width={w} height={h} rx={h / 2.4} />
    <path className="w ln" d={left ? `M${x + 6} ${y + h - 1} l-4 7 l9 -6` : `M${x + w - 6} ${y + h - 1} l4 7 l-9 -6`} />
    <rect className="w" x={x + 2} y={y + h - 4} width={w - 4} height={3} />
    {children}
  </>
);
const Heart = ({ x, y, s = 1, cls = 'a' }: { x: number; y: number; s?: number; cls?: string }) => (
  <path className={`${cls} ln`} transform={`translate(${x} ${y}) scale(${s})`} d="M0 6 C-9 -1 -6 -9 0 -4 C6 -9 9 -1 0 6z" />
);
const Phone = ({ x, y }: { x: number; y: number }) => (
  <>
    <rect className="d ln" x={x} y={y} width={20} height={34} rx={4} />
    <rect className="w" x={x + 4} y={y + 5} width={12} height={20} rx={1.5} />
  </>
);
const Loop = ({ x, y, r = 8 }: { x: number; y: number; r?: number }) => (
  <>
    <path className="ln" d={`M${x + r} ${y} a${r} ${r} 0 1 1 -${r * 0.6} -${r * 0.8}`} />
    <path className="ln" d={`M${x + r * 0.4 - 4} ${y - r * 0.8 - 4} l${r * 0.6 - 0.5} ${0.5} l-1 ${r * 0.6}`} />
  </>
);
const Q = ({ x, y }: { x: number; y: number }) => (
  <>
    <path className="ln" d={`M${x - 4} ${y - 3} a4 4 0 1 1 5 4 q-1 1 -1 3`} />
    <circle className="ink" cx={x} cy={y + 8} r={1.6} />
  </>
);
const Plate = ({ x, y, w = 30 }: { x: number; y: number; w?: number }) => (
  <>
    <ellipse className="w ln" cx={x} cy={y} rx={w / 2} ry={w / 7} />
    <ellipse className="ln" cx={x} cy={y - 1} rx={w / 3.4} ry={w / 14} />
  </>
);
const Cross = ({ x, y, s = 7 }: { x: number; y: number; s?: number }) => <path className="ln no" d={`M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}`} />;
const Check = ({ x, y }: { x: number; y: number }) => <path className="ln ok" d={`M${x - 6} ${y} l4 5 l9 -10`} />;
const Calendar = ({ x, y }: { x: number; y: number }) => (
  <>
    <rect className="w ln" x={x} y={y} width={28} height={26} rx={4} />
    <path className="a" d={`M${x + 1.5} ${y + 1.5} h25 v6 h-25z`} />
    <path className="ln" d={`M${x + 7} ${y - 3} v6 M${x + 21} ${y - 3} v6`} />
  </>
);

/** name → drawing (inner SVG content, 64×64). Keep names stable: content refers to them. */
export const PICS: Record<string, () => ReactElement> = {
  // ── family & respect ──
  'greet-elder': () => (
    <>
      <Person x={44} y={14} hair="g" body="d" w={15} h={30} />
      <path className="sk ln" d="M38 58 h10" />
      {/* younger person bowing, hand to the elder's feet */}
      <path className="b ln" d="M8 40 q6 -14 20 -10 l2 8 q-8 2 -14 10z" />
      <circle className="sk ln" cx={31} cy={40} r={6} />
      <path className="k" d="M25 40 a6 6 0 0 1 12 0 q-6 -3 -12 0z" />
      <path className="sk ln" d="M24 44 q6 8 14 13" />
    </>
  ),
  blessing: () => (
    <>
      <Person x={22} y={30} hair="k" body="b" r={7} h={18} />
      <Person x={44} y={14} hair="g" body="d" w={15} h={32} />
      <path className="sk ln" d="M38 28 q-10 -6 -16 -4" />
      <path className="ln spark" d="M14 14 l2 4 M22 10 v4 M30 14 l-2 4" />
    </>
  ),
  'in-laws': () => (
    <>
      <Person x={22} y={18} hair="g" body="a" w={16} h={30} />
      <path className="g" d="M15 17 q-2 10 3 16 h-4 q-4 -8 1 -16z" />
      <Person x={44} y={16} hair="g" body="d" w={17} h={32} />
      <path className="w ln" d="M38 7 q6 -6 12 0 v3 h-12z" />
    </>
  ),
  'come-sit': () => (
    <>
      <path className="b ln" d="M8 58 V10 h20 v48" />
      <circle className="ink" cx={23} cy={34} r={1.6} />
      <path className="a ln" d="M38 58 v-14 h18 v14 M38 44 v-16 a3 3 0 0 1 6 0 v16" />
      <path className="ln" d="M30 32 q8 -10 18 -6 m-4 -4 l4 4 l-5 3" />
    </>
  ),
  child: () => <Person x={32} y={22} r={9} hair="k" body="c" w={18} h={24} />,
  'here-you-go': () => (
    <>
      <path className="sk ln" d="M4 48 q14 -2 22 -10 h14 q4 0 4 4 h-12" />
      <path className="w ln" d="M30 22 h16 l-2 18 h-12z" />
      <path className="ln" d="M46 26 q6 1 5 6 q-1 4 -6 4" />
      <path className="ln steam" d="M35 16 q-2 -4 1 -8 M41 16 q-2 -4 1 -8" />
    </>
  ),
  /** An empty cup on a saucer: the container, not the coffee. */
  cup: () => (
    <>
      <path className="ln" d="M10 50 h40" />
      <path className="w ln" d="M18 24 h24 l-3 22 h-18z" />
      <path className="ln" d="M42 29 q8 1 7 8 q-1 6 -9 6" />
    </>
  ),
  'see-you': () => (
    <>
      <Person x={16} y={20} hair="k" body="b" />
      <Person x={48} y={20} hair="k" body="a" />
      <path className="sk ln" d="M23 34 l7 -10 M41 34 l-7 -10" />
      <path className="ln" d="M24 52 h16 m-4 -4 l4 4 l-4 4" />
    </>
  ),
  // ── how are you ──
  'how-are-you': () => (
    <>
      <Person x={20} y={30} hair="k" body="b" />
      <Bubble x={30} y={6} w={28} h={20} left>
        <Q x={44} y={14} />
      </Bubble>
    </>
  ),
  'i-am-fine': () => (
    <>
      <circle className="sk ln" cx={26} cy={30} r={16} />
      <circle className="ink" cx={20} cy={26} r={2} />
      <circle className="ink" cx={32} cy={26} r={2} />
      <path className="ln" d="M18 35 q8 7 16 0" />
      <path className="c ln" d="M46 40 v-8 q0 -6 4 -10 l2 2 l-1 6 h7 q3 0 2 4 l-2 8 q-1 3 -4 3 h-8z" />
    </>
  ),
  'and-you': () => (
    <>
      <Person x={14} y={24} hair="k" body="b" />
      <path className="sk ln" d="M20 40 h14" />
      <Person x={48} y={24} hair="k" body="a" />
      <Q x={48} y={6} />
    </>
  ),
  tired: () => (
    <>
      <circle className="sk ln" cx={26} cy={32} r={16} />
      <path className="ln" d="M17 30 q3 2 6 0 M29 30 q3 2 6 0 M21 41 h10" />
      <rect className="w ln" x={46} y={20} width={12} height={26} rx={2} />
      <rect className="no-fill" x={49} y={39} width={6} height={4} />
      <path className="ln" d="M49 16 h6" />
      <path className="ln zz" d="M40 6 h6 l-6 6 h6" />
    </>
  ),
  'whats-your-name': () => (
    <>
      <rect className="w ln" x={6} y={18} width={34} height={24} rx={4} />
      <path className="a" d="M7.5 19.5 h31 v6 h-31z" />
      <path className="ln" d="M12 32 h22 M12 37 h14" />
      <Q x={50} y={26} />
    </>
  ),
  'where-from': () => (
    <>
      <circle className="b ln" cx={28} cy={34} r={20} />
      <path className="c" d="M16 26 q6 -6 12 -2 q2 6 -4 8 q-6 2 -8 -6z M32 40 q8 -4 12 2 q-4 8 -10 6z" />
      <path className="a ln" d="M50 6 a7 7 0 0 1 7 7 q0 6 -7 13 q-7 -7 -7 -13 a7 7 0 0 1 7 -7z" />
      <circle className="w" cx={50} cy={13} r={2.5} />
      <path className="ln dash" d="M48 28 q-8 8 -18 6" />
    </>
  ),
  'dont-understand': () => (
    <>
      <Person x={30} y={30} r={11} hair="k" body="b" w={20} h={14} />
      <path className="ln" d="M24 30 h4 M33 30 h4 M26 37 q4 -2 8 0" />
      <path className="ln scribble" d="M14 10 q6 -6 10 0 q4 6 8 -2 q4 -6 8 2 q3 6 8 -2" />
    </>
  ),
  'once-more': () => (
    <>
      <Bubble x={6} y={8} w={34} h={24} left>
        <path className="ln" d="M14 20 h18" />
      </Bubble>
      <Loop x={46} y={44} r={10} />
    </>
  ),
  'what-means': () => (
    <>
      <path className="w ln" d="M6 16 q12 -6 24 0 v36 q-12 -6 -24 0z M30 16 q12 -6 24 0 v36 q-12 -6 -24 0z" />
      <path className="ln" d="M11 24 h14 M11 30 h10 M35 24 h14" />
      <Q x={42} y={34} />
    </>
  ),
  'excuse-me': () => (
    <>
      <Person x={26} y={26} hair="k" body="b" />
      <path className="sk ln" d="M34 40 l8 -14 v-12 q0 -3 3 -3 q3 0 3 3 v12" />
      <path className="ln" d="M52 8 l4 -3 M54 14 h5" />
    </>
  ),
  'anything-else': () => (
    <>
      <Plate x={26} y={44} w={36} />
      <circle className="c ln" cx={46} cy={20} r={10} />
      <path className="ln" d="M46 14 v12 M40 20 h12" />
      <Q x={22} y={20} />
    </>
  ),
  // ── at the table ──
  full: () => (
    <>
      <path className="b ln" d="M10 58 v-18 q0 -16 14 -16 q16 0 16 18 v16" />
      <circle className="sk ln" cx={24} cy={14} r={8} />
      <path className="k" d="M16 13 a8 8 0 0 1 16 0 q-8 -4 -16 0z" />
      <path className="ln" d="M14 44 q10 10 24 0" />
      <path className="sk ln" d="M44 38 v-14 q0 -3 3 -3 q3 0 3 3 v8 M50 28 q0 -3 3 -3 q3 0 3 3 v14 q0 8 -8 8 h-2" />
    </>
  ),
  'more-food': () => (
    <>
      <Plate x={28} y={48} w={40} />
      <path className="a ln" d="M18 44 q10 -10 20 0" />
      <path className="ln" d="M52 8 l-8 16" />
      <path className="g ln" d="M38 22 q6 -4 12 2 q-4 6 -12 -2z" />
      <circle className="c ln" cx={52} cy={40} r={7} />
      <path className="ln" d="M52 36 v8 M48 40 h8" />
    </>
  ),
  'thanks-meal': () => (
    <>
      <Plate x={22} y={46} w={34} />
      <path className="sk ln" d="M44 50 v-18 q0 -6 5 -12 l1 0 v18 M54 50 v-18 q0 -6 -5 -12" />
      <path className="ln spark" d="M40 10 l2 4 M48 6 v4 M56 10 l-2 4" />
    </>
  ),
  fika: () => (
    <>
      <path className="w ln" d="M8 28 h22 l-3 22 h-16z" />
      <path className="ln" d="M30 32 q7 1 6 7 q-1 5 -7 5" />
      <path className="ln steam" d="M15 22 q-2 -4 1 -8 M22 22 q-2 -4 1 -8" />
      <circle className="a ln" cx={48} cy={42} r={11} />
      <path className="ln" d="M41 38 q7 -5 14 0 M43 45 q5 -3 10 0" />
    </>
  ),
  // ── health ──
  health: () => (
    <>
      <Heart x={32} y={30} s={2.6} />
      <path className="ln pulse" d="M8 34 h12 l4 -8 l5 16 l5 -12 l3 4 h19" />
    </>
  ),
  rest: () => (
    <>
      <path className="d ln" d="M4 50 h56 M6 50 v8 M58 50 v8" />
      <rect className="w ln" x={8} y={34} width={14} height={10} rx={4} />
      <circle className="sk ln" cx={22} cy={34} r={6} />
      <path className="b ln" d="M24 40 q2 -6 12 -6 h22 v16 h-34z" />
      <path className="ln zz" d="M40 10 h6 l-6 6 h6 M50 4 h4 l-4 4 h4" />
    </>
  ),
  'take-care': () => (
    <>
      <Heart x={32} y={30} s={1.8} />
      <path className="sk ln" d="M8 40 q4 -16 14 -22 l4 4 q-8 6 -10 20 M56 40 q-4 -16 -14 -22 l-4 4 q8 6 10 20" />
      <path className="ln" d="M10 46 q22 14 44 0" />
    </>
  ),
  // ── family news ──
  'miss-you': () => (
    <>
      <Person x={16} y={34} hair="k" body="b" />
      <circle className="w ln" cx={26} cy={22} r={2} />
      <circle className="w ln" cx={31} cy={15} r={3} />
      <path className="w ln" d="M36 4 h18 a8 8 0 0 1 0 16 h-18 a8 8 0 0 1 0 -16z" />
      <Heart x={45} y={12} s={0.9} />
    </>
  ),
  'next-month': () => (
    <>
      <Calendar x={6} y={20} />
      <path className="ln" d="M12 36 h4 M20 36 h4 M28 36 h2 M12 42 h4" />
      <path className="ln" d="M38 34 h18 m-5 -5 l5 5 l-5 5" />
    </>
  ),
  // ── phone ──
  'cant-hear': () => (
    <>
      <Phone x={8} y={14} />
      <path className="ln" d="M36 22 q6 8 0 16 M42 18 q10 12 0 24" />
      <Cross x={50} y={30} s={9} />
    </>
  ),
  'call-again': () => (
    <>
      <Phone x={8} y={14} />
      <Loop x={44} y={32} r={10} />
    </>
  ),
  'cant-see': () => (
    <>
      <rect className="d ln" x={6} y={12} width={42} height={30} rx={4} />
      <rect className="w" x={10} y={16} width={34} height={22} rx={2} />
      <path className="ln" d="M22 50 h10 M27 42 v8" />
      <Cross x={27} y={27} s={7} />
    </>
  ),
  'bye-blessing': () => (
    <>
      <path className="sk ln" d="M20 52 v-16 l-6 -10 q-2 -4 2 -5 l6 8 v-16 q0 -3 3 -3 q3 0 3 3 v12 v-15 q0 -3 3 -3 q3 0 3 3 v15 v-11 q0 -3 3 -3 q3 0 3 3 v20 q0 12 -10 18" />
      <Heart x={50} y={14} s={1} />
      <path className="ln" d="M6 14 q-2 6 2 10 M10 8 q-4 10 2 18" />
    </>
  ),
  'weak-signal': () => (
    <>
      <rect className="c ln" x={8} y={44} width={8} height={10} rx={1} />
      <rect className="c ln" x={20} y={36} width={8} height={18} rx={1} />
      <rect className="w ln" x={32} y={26} width={8} height={28} rx={1} />
      <rect className="w ln" x={44} y={14} width={8} height={40} rx={1} />
    </>
  ),
  // ── festivals & gurdwara ──
  gurdwara: () => (
    <>
      <path className="w ln" d="M8 58 v-20 h48 v20z" />
      <path className="w ln" d="M20 38 q0 -16 12 -18 q12 2 12 18z" />
      <path className="ln" d="M32 20 v-6" />
      <path className="a ln" d="M52 38 v-34 M52 6 l-9 4 l9 4" />
      <path className="b ln" d="M28 58 v-10 a4 4 0 0 1 8 0 v10" />
    </>
  ),
  langar: () => (
    <>
      <path className="d" d="M2 52 h60 v8 h-60z" />
      {[12, 32, 52].map((x) => (
        <g key={x}>
          <circle className="sk ln" cx={x} cy={24} r={6} />
          <path className="a" d={`M${x - 6} 22 a6 6 0 0 1 12 0 q-6 -4 -12 0z`} />
          <path className="b ln" d={`M${x - 7} 48 v-10 a7 7 0 0 1 14 0 v10`} />
          <ellipse className="w ln" cx={x} cy={50} rx={7} ry={2.5} />
        </g>
      ))}
    </>
  ),
  'cover-head': () => (
    <>
      <circle className="sk ln" cx={32} cy={34} r={14} />
      <path className="a ln" d="M16 34 q0 -22 16 -22 q16 0 16 22 q-4 -12 -16 -12 q-12 0 -16 12z" />
      <path className="a ln" d="M46 30 q8 10 4 26" />
      <circle className="ink" cx={27} cy={36} r={1.8} />
      <circle className="ink" cx={37} cy={36} r={1.8} />
    </>
  ),
  // ── opinions ──
  agree: () => (
    <>
      <Bubble x={4} y={8} w={26} h={20} left>
        <Check x={16} y={18} />
      </Bubble>
      <Bubble x={34} y={26} w={26} h={20}>
        <Check x={46} y={36} />
      </Bubble>
    </>
  ),
  because: () => (
    <>
      <circle className="b ln" cx={14} cy={32} r={9} />
      <path className="ln" d="M26 32 h16 m-5 -6 l6 6 l-6 6" />
      <circle className="a ln" cx={52} cy={32} r={7} />
    </>
  ),
  maybe: () => (
    <>
      <path className="sk ln" d="M14 40 q-6 -8 -2 -16 l6 4 M50 40 q6 -8 2 -16 l-6 4" />
      <Person x={32} y={22} hair="k" body="b" w={16} h={22} />
      <path className="ln" d="M28 22 h3 M34 21 h3 M28 28 q4 2 8 -1" />
    </>
  ),
  'just-right': () => (
    <>
      <path className="ln" d="M32 10 v40 M18 56 h28 M10 20 h44" />
      <path className="b ln" d="M10 20 l-6 14 h12z" />
      <path className="a ln" d="M54 20 l-6 14 h12z" />
      <circle className="c ln" cx={32} cy={10} r={4} />
    </>
  ),
  'shoes-off': () => (
    <>
      <path className="b ln" d="M40 58 V8 h18 v50" />
      <path className="a ln" d="M6 48 h12 q2 -6 8 -6 q6 2 6 8 h-26z" />
      <path className="a ln" d="M8 58 h12 q2 -6 8 -6 q6 2 6 8 h-26z" />
    </>
  ),
};

export const PIC_NAMES = Object.keys(PICS);

/** A drawn picture by name, sized like the emoji it replaces (1em). */
export function Pic({ name, label }: { name: string; label?: string }) {
  const draw = PICS[name];
  if (!draw) return <span aria-hidden="true">❔</span>;
  return (
    <svg className="pic" viewBox="0 0 64 64" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {draw()}
    </svg>
  );
}

/** A visual string: a `pic:<name>` drawing, or the emoji text as it is. */
export function VisualContent({ v }: { v: string }) {
  if (!v.includes('pic:')) return <>{v}</>;
  // a drawing can sit inside a form template too (e.g. "{v}{v}" for a plural)
  return (
    <>
      {v.split(/(pic:[a-z0-9-]+)/).map((part, i) => {
        const n = picName(part);
        return n ? <Pic key={i} name={n} /> : part;
      })}
    </>
  );
}
