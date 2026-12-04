import { useEffect, useMemo, useState, type ReactNode, type Ref } from 'react';
import { Sparkles } from 'lucide-react';
import type { Editor } from 'grapesjs';
import { dateTime } from '@/lib/format';
import { Icon } from './icons';
import styles from './GrapesEditor.module.css';

const tools = [
  { id: 'blocks', label: 'Bloques' },
  { id: 'layers', label: 'Capas' },
  { id: 'history', label: 'Historial' },
  { id: 'ai', label: 'Zomak AI' },
] as const;

export interface PublishedVersion {
  id: string;
  publishedAt: string;
}

const searchable = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

interface EditorSidebarProps {
  editor: Editor | null;
  blocksMount: Ref<HTMLDivElement>;
  layersMount: Ref<HTMLDivElement>;
  versions: PublishedVersion[];
  busy: boolean;
  onRestore: (id: string) => void;
  onTemplate: () => void;
  aiPanel: ReactNode;
}

export function EditorSidebar({
  editor,
  blocksMount,
  layersMount,
  versions,
  busy,
  onRestore,
  onTemplate,
  aiPanel,
}: EditorSidebarProps) {
  const [tool, setTool] = useState<(typeof tools)[number]['id']>('blocks');
  const [query, setQuery] = useState('');
  const [version, setVersion] = useState('');
  const search = searchable(query.trim());
  const available = useMemo(
    () =>
      editor?.Blocks.getAll().models.filter((block) =>
        searchable(block.getLabel()).includes(search),
      ),
    [editor, search],
  );
  const selectedVersion = versions.some(({ id }) => id === version)
    ? version
    : '';

  useEffect(() => {
    if (available) editor?.Blocks.render(available);
  }, [editor, available]);

  return (
    <>
      <nav className={styles.rail} aria-label="Herramientas del editor">
        {tools.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={styles.iconButton}
            title={label}
            aria-label={label}
            aria-controls={`builder-${id}`}
            aria-pressed={tool === id}
            onClick={() => setTool(id)}
          >
            {id === 'ai' ? <Sparkles size={16} /> : <Icon name={id} />}
          </button>
        ))}
      </nav>

      <aside
        className={styles.library}
        aria-label="Herramientas laterales"
        inert={busy}
      >
        <div
          id="builder-blocks"
          className={styles.pane}
          hidden={tool !== 'blocks'}
        >
          <div className={styles.paneHeader}>
            <h2>Biblioteca</h2>
            <label className={styles.search}>
              <Icon name="search" />
              <input
                type="search"
                aria-label="Buscar bloques"
                placeholder="Buscar bloques"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <button
              type="button"
              className={styles.button}
              disabled={!editor || busy}
              onClick={onTemplate}
            >
              Añadir plantilla de restaurante
            </button>
          </div>
          <div className={styles.panelScroll}>
            <div ref={blocksMount} />
            {available?.length === 0 && (
              <p className={styles.panelMessage}>Sin resultados.</p>
            )}
          </div>
        </div>
        <div
          id="builder-layers"
          className={styles.pane}
          hidden={tool !== 'layers'}
        >
          <div className={styles.paneHeader}>
            <h2>Capas</h2>
          </div>
          <div className={styles.panelScroll} ref={layersMount} />
        </div>
        <div
          id="builder-history"
          className={styles.pane}
          hidden={tool !== 'history'}
        >
          <div className={styles.paneHeader}>
            <h2>Historial</h2>
          </div>
          <div className={styles.history}>
            {versions.length > 0 ? (
              <>
                <label>
                  Versión publicada
                  <select
                    value={selectedVersion}
                    onChange={(event) => setVersion(event.target.value)}
                  >
                    <option value="">Seleccionar versión</option>
                    {versions.map(({ id, publishedAt }) => (
                      <option key={id} value={id}>
                        {dateTime(publishedAt)}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className={styles.button}
                  disabled={!selectedVersion || busy}
                  onClick={() => onRestore(selectedVersion)}
                >
                  Restaurar como borrador
                </button>
              </>
            ) : (
              <p>Aún no hay versiones publicadas.</p>
            )}
          </div>
        </div>
        <div
          id="builder-ai"
          className={styles.panelScroll}
          hidden={tool !== 'ai'}
        >
          {aiPanel}
        </div>
      </aside>
    </>
  );
}
