'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Alto máximo, por si la página usa alturas relativas a la ventana (100vh). */
const MAX_HEIGHT = 6000;

/**
 * Página digital publicada desde Gestión, a todo lo ancho y con su alto real:
 * el restaurante decide todo lo que se ve en esta sección. Sin scripts: el
 * marco solo comparte origen para que Zomak-Go mida su alto.
 */
export function PublishedPage({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(480);
  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    // Se mide el contenido, no la ventana: así 100vh no crece sin fin.
    const content = Math.max(
      doc.body.scrollHeight,
      doc.body.getBoundingClientRect().height,
    );
    if (content > 0) setHeight(Math.min(MAX_HEIGHT, Math.ceil(content) + 1));
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure, html]);
  return (
    <iframe
      ref={frame}
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      id="digital-page"
      className="digital-page"
      title="Página digital del restaurante"
      srcDoc={html}
      style={{ height }}
      onLoad={measure}
    />
  );
}
