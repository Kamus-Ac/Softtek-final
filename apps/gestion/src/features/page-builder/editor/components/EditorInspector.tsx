import { useState, type Ref } from 'react';
import { Icon } from './icons';
import styles from './GrapesEditor.module.css';

export function EditorInspector({
  selection,
  stylesMount,
  traitsMount,
  busy,
}: {
  selection: string;
  stylesMount: Ref<HTMLDivElement>;
  traitsMount: Ref<HTMLDivElement>;
  busy: boolean;
}) {
  const [tab, setTab] = useState<'styles' | 'traits'>('styles');

  return (
    <aside className={styles.inspector} aria-label="Inspector" inert={busy}>
      <div
        className={styles.inspectorTabs}
        role="group"
        aria-label="Panel del inspector"
      >
        <button
          type="button"
          aria-pressed={tab === 'styles'}
          aria-controls="builder-styles"
          onClick={() => setTab('styles')}
        >
          Estilos
        </button>
        <button
          type="button"
          aria-pressed={tab === 'traits'}
          aria-controls="builder-traits"
          onClick={() => setTab('traits')}
        >
          Ajustes
        </button>
      </div>
      {selection ? (
        <div className={styles.selection} title={selection}>
          <Icon name="cursor" /> <span>{selection}</span>
        </div>
      ) : (
        <div className={styles.emptyInspector}>
          <span>
            <Icon name="cursor" />
          </span>
          <p>Selecciona un elemento</p>
          <small>Sus estilos y ajustes aparecerán aquí.</small>
        </div>
      )}
      <div
        id="builder-styles"
        className={styles.panelScroll}
        hidden={!selection || tab !== 'styles'}
        ref={stylesMount}
      />
      <div
        id="builder-traits"
        className={styles.panelScroll}
        hidden={!selection || tab !== 'traits'}
        ref={traitsMount}
      />
    </aside>
  );
}
