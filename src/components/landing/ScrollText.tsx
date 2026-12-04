'use client';

import { useEffect, useRef } from 'react';

/**
 * The homepage's opening statement: a few large paragraphs that fill in word
 * by word as they are scrolled through, so the argument is read at the pace
 * it is made.
 *
 * Rendered fully legible. Only once this has mounted does it dim the words
 * still ahead of the reader, so a visitor without JavaScript, a crawler, or
 * anyone who asked for reduced motion gets plain dark text.
 */
export function ScrollText({ paragraphs }: { paragraphs: readonly string[] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const block = ref.current;
    if (!block) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const words = Array.from(block.querySelectorAll<HTMLElement>('[data-word]'));
    let frame = 0;
    let lit = -1;

    const paint = () => {
      frame = 0;
      const rect = block.getBoundingClientRect();
      const vh = window.innerHeight;
      // Starts as the block's top passes 80% of the way down the screen and
      // is done once its bottom reaches the middle.
      const start = vh * 0.8;
      const end = vh * 0.5 - rect.height;
      const progress = Math.min(1, Math.max(0, (start - rect.top) / (start - end)));
      const next = Math.round(progress * words.length);
      if (next === lit) return;
      lit = next;
      words.forEach((word, i) => {
        word.style.opacity = i < next ? '1' : '0.28';
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };

    paint();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      words.forEach((word) => {
        word.style.opacity = '';
      });
    };
  }, []);

  return (
    <div ref={ref} className="space-y-7 sm:space-y-9">
      {paragraphs.map((paragraph) => (
        <p
          key={paragraph}
          className="text-pretty text-2xl font-medium leading-[1.4] tracking-tight antialiased sm:text-[2rem] sm:leading-[1.45]"
        >
          {paragraph.split(' ').map((word, i) => (
            <span key={i} data-word="" className="transition-opacity duration-300 ease-out">
              {word}{' '}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}
