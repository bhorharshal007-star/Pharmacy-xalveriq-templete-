import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** True when the visitor asked the OS for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Fades its content up the first time it scrolls into view. Content is always present for screen readers. */
export function Reveal({ children, className = '', delay = 0, as: Tag = 'div' }: { children: ReactNode; className?: string; delay?: number; as?: 'div' | 'section' | 'li' }) {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const style = delay ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined;
  return (
    <Tag ref={ref as never} className={`reveal${shown ? ' is-in' : ''}${className ? ` ${className}` : ''}`} style={style}>
      {children}
    </Tag>
  );
}

/** Cycles through words with a typing effect; returns the first word unchanged when motion is reduced. */
export function useTypedText(words: string[], active = true): string {
  const [text, setText] = useState(words[0] ?? '');
  const key = words.join('|');
  useEffect(() => {
    const list = key.split('|');
    if (!active || prefersReducedMotion() || list.length < 2) {
      setText(list[0] ?? '');
      return;
    }
    let i = 0;
    let n = list[0].length;
    let deleting = true;
    let timer: number;
    const tick = () => {
      const word = list[i];
      if (deleting) {
        n -= 1;
        if (n <= 0) {
          deleting = false;
          i = (i + 1) % list.length;
          n = 0;
        }
      } else {
        n += 1;
      }
      const current = list[i];
      setText(current.slice(0, Math.max(0, n)));
      let wait = deleting ? 35 : 75;
      if (!deleting && n >= current.length) {
        deleting = true;
        wait = 1900;
      }
      if (word !== current && n === 0) wait = 250;
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 2200);
    return () => window.clearTimeout(timer);
  }, [key, active]);
  return text;
}
