import Image from 'next/image';
import type { ReactNode } from 'react';
import { Icon } from './icons';
import styles from './GrapesEditor.module.css';

export const devices = [
  { id: 'desktop', label: 'Escritorio' },
  { id: 'tablet', label: 'Tablet' },
  { id: 'mobile', label: 'Móvil' },
] as const;

interface EditorToolbarProps {
  restaurant: string;
  status: string;
  dirty: boolean;
  device: string;
  disabled: boolean;
  busy: boolean;
  onDevice: (device: string) => void;
  onExit: () => void;
  onPreview: () => void;
  onSave: () => void;
  onPublish: () => void;
  extensions?: ReactNode;
}

export function EditorToolbar({
  restaurant,
  status,
  dirty,
  device,
  disabled,
  busy,
  onDevice,
  onExit,
  onPreview,
  onSave,
  onPublish,
  extensions,
}: EditorToolbarProps) {
  return (
    <header className={styles.topbar}>
      <div className={styles.identity}>
        <button
          type="button"
          className={styles.iconButton}
          title="Volver a Gestión"
          aria-label="Volver a Gestión"
          disabled={busy}
          onClick={onExit}
        >
          <Icon name="back" />
        </button>
        <Image
          className={styles.wordmark}
          src="/zomak-white.svg"
          width={102}
          height={26}
          alt="Zomak"
          unoptimized
        />
        <span className={styles.divider} />
        <span className={styles.restaurant} title={restaurant}>
          {restaurant}
        </span>
      </div>

      <div className={styles.devices} role="group" aria-label="Dispositivo">
        {devices.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={styles.iconButton}
            aria-label={label}
            title={label}
            aria-pressed={device === id}
            disabled={disabled}
            onClick={() => onDevice(id)}
          >
            <Icon name={id} />
          </button>
        ))}
      </div>

      <div className={styles.actions}>
        <span
          id="editor-status"
          className={styles.status}
          role="status"
          title={status}
          data-dirty={dirty}
        >
          {status}
        </span>
        {extensions}
        <button
          type="button"
          className={styles.quietButton}
          disabled={disabled}
          onClick={onPreview}
        >
          <Icon name="preview" /> Vista previa
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={onSave}
        >
          <Icon name="save" /> Guardar borrador
        </button>
        <button
          type="button"
          className={styles.primaryButton}
          disabled={disabled}
          onClick={onPublish}
        >
          <Icon name="publish" /> Publicar página
        </button>
      </div>
    </header>
  );
}
