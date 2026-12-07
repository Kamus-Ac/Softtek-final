import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Undo2 } from 'lucide-react';
import '../../../../App.css'
import './landing.css'

import HeroI1 from '../../assets/images/landing-page/hero-carousel/louis-hansel-wVoP_Q2Bg_A-unsplash.webp'
import HeroI2 from '../../assets/images/landing-page/hero-carousel/imin-technology-p7UtCeog33Q-unsplash.webp'
import HeroI3 from '../../assets/images/landing-page/hero-carousel/caroline-hernandez-3-CbMmMiNYQ-unsplash.webp'

type HeroSlide = {
  image: string;
  heading: ReactNode;
  content?: ReactNode;
};

const Heading1 = (
  <>
    An <span className="tracking-normal">OPTIMIZED</span> <br></br> service for you, <br></br> and your <br></br> customers.
  </>
);

const Heading2 = (
  <>
    A <span className="tracking-normal">MODERN</span> <br></br> approach to <br></br> your business.
  </>
);
const Heading3 = (
  <>
    Just focus <br></br> on what matters.
  </>
);
const Content1 = (
  <>
    We provide a wide range of services to help you optimize your business needs.
  </>
);

const slides: HeroSlide[] = [
  { image: HeroI1.src, heading: Heading3, content: Content1 },
  { image: HeroI2.src, heading: Heading3, content: Content1 },
  { image: HeroI3.src, heading: Heading3, content: Content1 },
];
const slideDuration = 8000;
const heroPositionYRange = { start: 0, end: 100 };

function Hero() {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [loadedImages, setLoadedImages] = useState<Set<string>>(() => new Set());
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setCurrentSlide((slide) => (slide + 1) % slides.length);
    }, slideDuration);

    return () => window.clearTimeout(timeout);
  }, [currentSlide]);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) return;

    const heroImages = hero.querySelectorAll<HTMLImageElement>('.Hero-image');
    let isVisible = false;
    let animationFrame = 0;

    const applyPosition = (progress: number) => {
      const positionY =
        heroPositionYRange.start + progress * (heroPositionYRange.end - heroPositionYRange.start);

      heroImages.forEach((image) => {
        image.style.objectPosition = `0% ${positionY}%`;
      });
    };

    const updatePosition = () => {
      animationFrame = 0;
      if (!isVisible) return;

      const bounds = hero.getBoundingClientRect();
      const sectionTop = bounds.top + window.scrollY;
      const progressStart = Math.max(0, sectionTop - window.innerHeight);
      const progressEnd = sectionTop + bounds.height;
      const progress = Math.min(
        1,
        Math.max(0, (window.scrollY - progressStart) / Math.max(1, progressEnd - progressStart)),
      );

      applyPosition(progress);
    };

    const schedulePositionUpdate = () => {
      if (isVisible && !animationFrame) {
        animationFrame = window.requestAnimationFrame(updatePosition);
      }
    };

    const observer = new IntersectionObserver(([entry]) => {
      const wasVisible = isVisible;
      isVisible = entry.isIntersecting;
      if (isVisible) {
        window.addEventListener('scroll', schedulePositionUpdate, { passive: true });
        window.addEventListener('resize', schedulePositionUpdate);
        schedulePositionUpdate();
      } else if (wasVisible) {
        if (entry.boundingClientRect.bottom <= 0) {
          applyPosition(1);
        } else if (entry.boundingClientRect.top >= window.innerHeight) {
          applyPosition(0);
        }
        window.removeEventListener('scroll', schedulePositionUpdate);
        window.removeEventListener('resize', schedulePositionUpdate);
        if (animationFrame) {
          window.cancelAnimationFrame(animationFrame);
          animationFrame = 0;
        }
      }
    });

    observer.observe(hero);

    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', schedulePositionUpdate);
      window.removeEventListener('resize', schedulePositionUpdate);
      if (animationFrame) window.cancelAnimationFrame(animationFrame);
    };
  }, []);

  return (
    <section ref={heroRef} id="landing-hero" className="Landing-hero">
      {slides.map((slide, index) => {
        const isCurrent = index === currentSlide;
        const isLoaded = loadedImages.has(slide.image);

        return (
          <div key={slide.image}>
            <img
              src={slide.image}
              alt="Hero Content"
              className={`Hero-image transition-[opacity,filter] duration-300 ease-out ${
                isCurrent && isLoaded ? 'opacity-100 [--hero-blur:0px]' : 'opacity-0 [--hero-blur:8px]'
              }`}
              style={{ objectPosition: `0% 50%` }}
              onLoad={() => {
                setLoadedImages((loaded) => new Set(loaded).add(slide.image));
              }}
            />
            {isCurrent && !isLoaded && <div className="hero-skeleton" aria-hidden="true" />}
          </div>
        );
      })}

      <div className="flex flex-col gap-4 md:gap-6 justify-center items-start w-full px-8 py-16 pl-8 md:pl-16 lg:pl-32">
        <h1 className="text-5xl md:text-7xl lg:text-8xl text-white font-bold font-dm-sans leading-10 md:leading-14 lg:leading-18 tracking-tighter justify-start">
          {slides[currentSlide].heading}
        </h1>
        {slides[currentSlide].content && (
          <div className="font-dm-sans text-sm md:text-md lg:text-lg max-w-md lg:max-w-xl text-white">{slides[currentSlide].content}</div>
        )}

        <div className="flex flex-row justify-center items-cente gap-3">
          <button className="accent-button px-4">
            Explore the Demo
          </button>

          <button className="invisible-accent-button px-4">
            Leave it to us
            <Undo2 className="rotate-180 size-6 translate-0.5" />
          </button>
        </div>

      </div>

      <div className="carousel-ports" role="group" aria-label="Carousel navigation">
        {slides.map((slide, index) => (
          <button
            key={slide.image}
            type="button"
            className={`carousel-port${index === currentSlide ? ' current' : ''}`}
            aria-label={`Go to slide ${index + 1}`}
            aria-pressed={index === currentSlide}
            onClick={() => setCurrentSlide(index)}
          >
            {index === currentSlide && <span className="carousel-progress" />}
          </button>
        ))}
      </div>
    </section>
  );
}

export default Hero;