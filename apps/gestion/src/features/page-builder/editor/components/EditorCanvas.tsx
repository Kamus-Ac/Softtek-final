import type { Ref } from 'react';
import { LoadingState, Notice } from '@/components/ui/Feedback';
import { devices } from './EditorToolbar';
import { Icon } from './icons';
import styles from './GrapesEditor.module.css';

export interface CanvasControls {
  device: string;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
}

export function EditorCanvas({
  mount,
  controls,
  ready,
  busy,
  error,
  onUndo,
  onRedo,
  onZoom,
}: {
  mount: Ref<HTMLDivElement>;
  controls: CanvasControls;
  ready: boolean;
  busy: boolean;
  error: string;
  onUndo: () => void;
  onRedo: () => void;
  onZoom: (zoom: number) => void;
}) {
  const { device, zoom, canUndo, canRedo } = controls;
  const currentDevice = devices.find(({ id }) => id === device) ?? devices[0];
  const disabled = !ready || busy;

  return (
    <section className={styles.canvasRegion} aria-label="Lienzo">
      <div className={styles.canvasTop}>
        <span>
          <Icon name={currentDevice.id} /> {currentDevice.label}
        </span>
        {error && (
          <Notice tone="error" title="No se pudo preparar el editor">
            {error}
          </Notice>
        )}
      </div>
      <div className={styles.stage} inert={busy}>
        <div id="gjs" className={styles.canvas} ref={mount} />
        {!ready && !error && (
          <div className={styles.loading}>
            <LoadingState
              title="Preparando el lienzo"
              description="Estamos abriendo el borrador y las herramientas de edición."
              shape="canvas"
            />
          </div>
        )}
      </div>
      <div className={styles.canvasFooter}>
        <div
          className={styles.canvasTools}
          role="group"
          aria-label="Historial de edición"
        >
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Deshacer"
            title="Deshacer"
            disabled={disabled || !canUndo}
            onClick={onUndo}
          >
            <Icon name="undo" />
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Rehacer"
            title="Rehacer"
            disabled={disabled || !canRedo}
            onClick={onRedo}
          >
            <Icon name="redo" />
          </button>
        </div>
        <div
          className={styles.canvasTools}
          role="group"
          aria-label="Zoom del lienzo"
        >
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Alejar"
            title="Alejar"
            disabled={disabled || zoom <= 25}
            onClick={() => onZoom(Math.max(25, zoom - 10))}
          >
            <Icon name="minus" />
          </button>
          <button
            type="button"
            className={styles.zoomValue}
            aria-label={`Zoom ${zoom} %. Restablecer zoom`}
            title="Restablecer zoom"
            disabled={disabled}
            onClick={() => onZoom(100)}
          >
            {zoom}%
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Acercar"
            title="Acercar"
            disabled={disabled || zoom >= 200}
            onClick={() => onZoom(Math.min(200, zoom + 10))}
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>
    </section>
  );
}
