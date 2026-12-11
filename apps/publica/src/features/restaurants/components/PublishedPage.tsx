'use client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { freezeViewportUnits } from '../utils/viewport-units';

/** Alto máximo, por si la página crece sin control. */
const MAX_HEIGHT = 6000;
/** Alto de ventana supuesto antes de conocer el real (800 px). */
const DEFAULT_VH = 8;

// Se lee una sola vez por render y no se suscribe al cambio de tamaño: en
// móvil la barra del navegador cambia el alto al desplazarse y recargar el
// marco por eso sería molesto.
const noSubscription = () => () => {};
const viewportUnit = () => Math.max(4, Math.round(window.innerHeight) / 100);
const serverViewportUnit = () => DEFAULT_VH;

/**
 * Página digital publicada desde Gestión, a todo lo ancho y con su alto real:
 * el restaurante decide todo lo que se ve en esta sección. Sin scripts: el
 * marco solo comparte origen para que Zomak-Go mida su alto.
 *
 * Dentro del marco, `vh` mide el marco y no la ventana: una portada de
 * `100vh` crecería cada vez que el marco se ajusta a su contenido. Por eso las
 * unidades `vh` del CSS se fijan al alto de la ventana de Zomak-Go.
 */
export function PublishedPage({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(480);
  const vh = useSyncExternalStore(
    noSubscription,
    viewportUnit,
    serverViewportUnit,
  );
  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    const content = Math.max(
      doc.body.scrollHeight,
      doc.body.getBoundingClientRect().height,
    );
    if (content > 0) setHeight(Math.min(MAX_HEIGHT, Math.ceil(content) + 1));
  }, []);
  useEffect(() => {
    // El marco puede terminar de cargar antes de que React se hidrate y su
    // onLoad se pierde: además de medir ahora, se observa el cuerpo del marco.
    let observer: ResizeObserver | undefined;
    const watch = () => {
      measure();
      const body = frame.current?.contentDocument?.body;
      observer?.disconnect();
      if (body && typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure);
        observer.observe(body);
      }
    };
    const element = frame.current;
    watch();
    element?.addEventListener('load', watch);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      element?.removeEventListener('load', watch);
      window.removeEventListener('resize', measure);
    };
  }, [measure, html, vh]);
  return (
    <iframe
      ref={frame}
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      id="digital-page"
      className="digital-page"
      title="Página digital del restaurante"
      srcDoc={freezeViewportUnits(html, vh)}
      style={{ height }}
    />
  );
}
