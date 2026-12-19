/** A drawn picture (src/ui/pics.tsx) instead of an emoji: `pic:<name>`. */
export const PIC_PREFIX = 'pic:';
export const picName = (v: string): string | null => (v.startsWith(PIC_PREFIX) ? v.slice(PIC_PREFIX.length).trim() : null);
