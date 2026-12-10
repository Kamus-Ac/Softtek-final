import { useLayoutEffect, useRef } from 'react';

function useSectionReveal() {
  const sectionRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !('IntersectionObserver' in window)) return;

    section.classList.add('landing-reveal-observed');

    const observer = new IntersectionObserver(
      ([entry]) => {
        section.classList.toggle(
          'landing-reveal-visible',
          entry.intersectionRatio >= 0.15,
        );
      },
      { threshold: 0.15 },
    );

    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return sectionRef;
}

export default useSectionReveal;
