'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor, ProjectData } from 'grapesjs';
import 'grapesjs/dist/css/grapes.min.css';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Modal } from '@/components/ui/Modal';
import { dateTime, errorMessage } from '@/lib/format';

interface Draft {
  projectData: ProjectData;
  html: string;
  css: string;
  publishedAt: string | null;
}
interface Version {
  id: string;
  publishedAt: string;
}
export function PageBuilder({ c }: { c: Workspace }) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<Editor | null>(null);
  const [status, setStatus] = useState('Cargando editor…');
  const [history, setHistory] = useState<Version[]>([]);
  const [version, setVersion] = useState('');
  const [preview, setPreview] = useState<{ html: string; css: string } | null>(
    null,
  );
  const [revision, setRevision] = useState(0);
  const { api, base, setError } = c;
  useEffect(() => {
    let active = true;
    async function mount() {
      const [draft, versions, { default: grapesjs }] = await Promise.all([
        api.request<Draft>(base + '/page'),
        api.request<Version[]>(base + '/page/history'),
        import('grapesjs'),
      ]);
      if (!active || !container.current) return;
      const instance = grapesjs.init({
        container: container.current,
        height: '65vh',
        storageManager: false,
        projectData: draft.projectData,
        canvas: { scripts: [] },
      });
      editor.current = instance;
      for (const [id, label, content] of [
        [
          'hero',
          'Portada',
          '<section style="padding:60px;text-align:center;background:#235638;color:white"><h1>Tu restaurante</h1><p>Una experiencia para compartir.</p></section>',
        ],
        [
          'text',
          'Historia',
          '<section style="padding:32px"><h2>Nuestra historia</h2><p>Escribe aquí tu historia.</p></section>',
        ],
        [
          'menu',
          'Menú',
          '<section style="padding:32px"><h2>Especialidades</h2><p>El menú y la reserva están disponibles debajo de tu página.</p></section>',
        ],
        [
          'contact',
          'Contacto',
          '<footer style="padding:32px"><h2>Visítanos</h2><p>Dirección y horarios del restaurante.</p></footer>',
        ],
      ])
        instance.Blocks.add(id, { label, category: 'Secciones', content });
      setHistory(versions);
      setStatus(
        draft.publishedAt
          ? 'Publicada: ' + dateTime(draft.publishedAt)
          : 'Sin publicar · Los cambios se guardan como borrador.',
      );
    }
    void mount().catch((error) => {
      if (active) setError(errorMessage(error));
    });
    return () => {
      active = false;
      editor.current?.destroy();
      editor.current = null;
    };
  }, [api, base, revision, setError]);
  const document = useCallback(() => {
    const instance = editor.current;
    if (!instance) throw new Error('El editor todavía está cargando');
    return {
      projectData: instance.getProjectData(),
      html: instance.getHtml(),
      css: instance.getCss() || '',
    };
  }, []);
  async function save() {
    await api.request(base + '/page', {
      method: 'PUT',
      body: JSON.stringify(document()),
    });
    setStatus('Borrador guardado: ' + new Date().toLocaleTimeString());
  }
  return (
    <section className="editor-panel">
      <div className="editor-toolbar">
        <strong>Página de {c.restaurant?.name}</strong>
        <div>
          <button
            disabled={c.busy}
            onClick={() =>
              void c.run(async () => {
                await save();
                c.setToast('Borrador guardado');
              })
            }
          >
            Guardar borrador
          </button>
          <button
            onClick={() => {
              try {
                setPreview(document());
              } catch (error) {
                setError(errorMessage(error));
              }
            }}
          >
            Vista previa
          </button>
          <button
            disabled={c.busy}
            onClick={() =>
              void c.run(async () => {
                await save();
                await api.post(base + '/page/publish');
                c.setToast(
                  'Página publicada. Ya aparece en el directorio público.',
                );
                setRevision((value) => value + 1);
              })
            }
          >
            Publicar página
          </button>
        </div>
      </div>
      <div className="history">
        <label>
          Versión publicada
          <select
            value={version}
            onChange={(event) => setVersion(event.target.value)}
          >
            <option value="">Seleccionar versión</option>
            {history.map((h) => (
              <option key={h.id} value={h.id}>
                {dateTime(h.publishedAt)}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!version || c.busy}
          onClick={() =>
            void c.run(async () => {
              await api.post(base + '/page/history/' + version + '/restore');
              setRevision((value) => value + 1);
              c.setToast('Versión restaurada como borrador');
            })
          }
        >
          Restaurar como borrador
        </button>
      </div>
      <div id="gjs" ref={container} />
      <p id="editor-status" className="editor-status">
        {status}
      </p>
      {preview && (
        <Modal title="Vista previa del borrador" close={() => setPreview(null)}>
          <iframe
            className="preview"
            sandbox=""
            title="Vista previa"
            srcDoc={
              '<!doctype html><style>' + preview.css + '</style>' + preview.html
            }
          />
          <button onClick={() => setPreview(null)}>Cerrar</button>
        </Modal>
      )}
    </section>
  );
}
