'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Hilera horizontal desplazable. En móvil se desliza con el dedo; en PC añade
 * flechas a los lados (y funciona con trackpad o Shift + rueda).
 */
export function Rail({
  className,
  label,
  children,
}: {
  className?: string;
  label: string;
  children: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () =>
      setEdges({
        start: el.scrollLeft <= 2,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
      });
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, []);

  const move = (direction: 1 | -1) => {
    const el = track.current;
    if (el)
      el.scrollBy({
        left: direction * el.clientWidth * 0.9,
        behavior: 'smooth',
      });
  };

  return (
    <div className="go-rail">
      <div
        ref={track}
        className={'go-carousel ' + (className ?? '')}
        role="region"
        aria-label={label}
        tabIndex={edges.start && edges.end ? undefined : 0}
      >
        {children}
      </div>
      {edges.start ? null : (
        <button
          type="button"
          className="go-rail-arrow is-prev"
          aria-label={'Anteriores en ' + label}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={20} aria-hidden />
        </button>
      )}
      {edges.end ? null : (
        <button
          type="button"
          className="go-rail-arrow is-next"
          aria-label={'Más en ' + label}
          onClick={() => move(1)}
        >
          <ChevronRight size={20} aria-hidden />
        </button>
      )}
    </div>
  );
}
