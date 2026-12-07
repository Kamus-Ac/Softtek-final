'use client';
import type { CameraTables } from '../hooks/use-camera-tables';
import { cameraStateLabel, waitLabel } from '../hooks/use-camera-tables';

/** Resumen de la cámara dentro de Mesas: qué ve y qué mesas esperan. */
export function CameraFloorStrip({
  camera,
  onSelect,
}: {
  camera: CameraTables;
  onSelect: (tableId: string) => void;
}) {
  if (camera.status === 'unavailable' || camera.status === 'loading')
    return null;
  if (camera.status === 'offline')
    return (
      <p className="camera-strip camera-offline" role="status">
        Cámara sin señal: las mesas se muestran solo con registros del personal.
      </p>
    );
  const busy = camera.tables.filter((t) => t.state !== 'free');
  return (
    <section className="camera-strip" aria-label="Según la cámara">
      <div className="camera-strip-head">
        <strong>Según la cámara</strong>
        <span>
          {busy.length} de {camera.tables.length} mesas ocupadas ·{' '}
          {camera.unattended.length} sin atender
        </span>
      </div>
      <ul>
        {[...camera.unattended, ...busy.filter((t) => t.state !== 'unattended')]
          .slice(0, 12)
          .map((t) => (
            <li key={t.tableId}>
              <button
                type="button"
                className={'camera-chip camera-' + t.state}
                onClick={() => onSelect(t.tableId)}
              >
                <strong>{t.label}</strong> {cameraStateLabel[t.state]} ·{' '}
                {t.customers} {t.customers === 1 ? 'persona' : 'personas'}
                {t.state === 'unattended' &&
                  ' · espera ' + waitLabel(t.secondsSinceService)}
              </button>
            </li>
          ))}
        {!busy.length && <li className="camera-empty">Salón vacío.</li>}
      </ul>
    </section>
  );
}

/** Aviso compacto para Cocina: mesas que la cámara ve esperando. */
export function CameraKitchenNotice({ camera }: { camera: CameraTables }) {
  if (camera.status !== 'ready' || !camera.unattended.length) return null;
  return (
    <p className="camera-strip camera-kitchen" role="status">
      <strong>Cámara:</strong>{' '}
      {camera.unattended
        .slice(0, 6)
        .map((t) => `${t.label} espera ${waitLabel(t.secondsSinceService)}`)
        .join(' · ')}
      . Prioriza sus tickets.
    </p>
  );
}

export function CameraTicketBadge({
  camera,
  tableId,
}: {
  camera: CameraTables;
  tableId: string;
}) {
  const t = camera.byTable[tableId];
  if (camera.status !== 'ready' || !t || t.state === 'free') return null;
  return (
    <span className={'camera-chip camera-' + t.state}>
      Cámara: {cameraStateLabel[t.state]}
      {t.state === 'unattended' && ' ' + waitLabel(t.secondsSinceService)}
    </span>
  );
}
