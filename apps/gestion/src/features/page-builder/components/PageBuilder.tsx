'use client';
import { ConfirmationToast } from '@/components/ui/Feedback';
import { useEffect, useRef, useState } from 'react';
import type { Editor, ProjectData } from 'grapesjs';
import 'grapesjs/dist/css/grapes.min.css';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { Modal } from '@/components/ui/Modal';
import { dateTime, errorMessage } from '@/lib/format';
import { CodeWorkspace } from '../editor/components/CodeWorkspace';
import { AiPanel } from '../editor/components/AiPanel';
import { getAiSelection } from '../editor/ai-proposal';
import {
  EditorCanvas,
  type CanvasControls,
} from '../editor/components/EditorCanvas';
import { EditorInspector } from '../editor/components/EditorInspector';
import {
  EditorSidebar,
  type PublishedVersion,
} from '../editor/components/EditorSidebar';
import { EditorToolbar } from '../editor/components/EditorToolbar';
import { Icon } from '../editor/components/icons';
import { createGrapesEditorConfig } from '../editor/config/grapes-editor-config';
import { readProjectCode } from '../editor/page-code';
import { insertRestaurantTemplate } from '../blocks/restaurant-template';
import type { RestaurantPageContext } from '../types/restaurant-widgets';
import {
  exportPageMarkup,
  pagePreview,
  type PageCode,
} from '../editor/page-export';
import styles from '../editor/components/GrapesEditor.module.css';

interface Draft {
  projectData: ProjectData;
  html: string;
  css: string;
  publishedAt: string | null;
}

const publicOrigin =
  process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || 'http://127.0.0.1:5175';

const initialControls: CanvasControls = {
  device: 'desktop',
  zoom: 100,
  canUndo: false,
  canRedo: false,
};

export function PageBuilder({ c }: { c: Workspace }) {
  const canvasMount = useRef<HTMLDivElement>(null);
  const blocksMount = useRef<HTMLDivElement>(null);
  const layersMount = useRef<HTMLDivElement>(null);
  const stylesMount = useRef<HTMLDivElement>(null);
  const traitsMount = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [controls, setControls] = useState(initialControls);
  const [selection, setSelection] = useState('');
  const [aiSelection, setAiSelection] =
    useState<ReturnType<typeof getAiSelection>>(null);
  const [status, setStatus] = useState('Cargando editor…');
  const [dirty, setDirty] = useState(false);
  const [history, setHistory] = useState<PublishedVersion[]>([]);
  const [preview, setPreview] = useState<PageCode | null>(null);
  const [code, setCode] = useState<PageCode | null>(null);
  const [revision, setRevision] = useState(0);
  const [restaurant, setRestaurant] = useState<RestaurantPageContext | null>(
    null,
  );
  const { api, base, restaurant: profile, setError } = c;

  useEffect(() => {
    let active = true;
    let instance: Editor | undefined;

    async function mount() {
      const [draft, versions, { default: grapesjs }, publicProfile] =
        await Promise.all([
          api.request<Draft>(base + '/page'),
          api.request<PublishedVersion[]>(base + '/page/history'),
          import('grapesjs'),
          profile
            ? api
                .request<RestaurantPageContext & { id: string }>(
                  '/public/restaurants/' + encodeURIComponent(profile.slug),
                )
                .catch(() => null)
            : null,
        ]);
      const canvas = canvasMount.current;
      const blocks = blocksMount.current;
      const layers = layersMount.current;
      const styles = stylesMount.current;
      const traits = traitsMount.current;
      if (!active || !canvas || !blocks || !layers || !styles || !traits)
        return;
      const currentRestaurant =
        publicProfile?.id === profile?.id
          ? publicProfile && { ...publicProfile, photoOrigin: publicOrigin }
          : (profile ?? null);
      const current = grapesjs.init(
        createGrapesEditorConfig(
          { canvas, blocks, layers, styles, traits },
          draft.projectData,
          currentRestaurant,
        ),
      );
      instance = current;

      function syncControls() {
        if (!active) return;
        setAiSelection(getAiSelection(current));
        setControls({
          device: current.getDevice(),
          zoom: current.Canvas.getZoom(),
          canUndo: current.UndoManager.hasUndo(),
          canRedo: current.UndoManager.hasRedo(),
        });
      }

      current.once('load', () => {
        if (!active) return;
        current.clearDirtyCount();
        syncControls();
        setHistory(versions);
        setRestaurant(currentRestaurant);
        setStatus(
          draft.publishedAt
            ? 'Publicada: ' + dateTime(draft.publishedAt)
            : 'Borrador sin publicar',
        );
        setEditor(current);
        current.on('component:toggled', () => {
          if (active) {
            setSelection(current.getSelected()?.getName() ?? '');
            setAiSelection(getAiSelection(current));
          }
        });
        current.on('device:select canvas:zoom undo redo', syncControls);
        current.on('update', () => {
          if (!active) return;
          setDirty(current.getDirtyCount() > 0);
          syncControls();
        });
      });
    }

    void mount().catch((error) => {
      if (active) setError(errorMessage(error));
    });
    return () => {
      active = false;
      instance?.destroy();
    };
  }, [api, base, profile, revision, setError]);

  useEffect(() => {
    if (!code) editor?.refresh();
  }, [code, editor]);

  function reload() {
    setEditor(null);
    setControls(initialControls);
    setSelection('');
    setAiSelection(null);
    setDirty(false);
    setStatus('Cargando editor…');
    setRevision((value) => value + 1);
  }

  async function save() {
    if (!editor) throw new Error('El editor todavía está cargando');
    await api.request(base + '/page', {
      method: 'PUT',
      body: JSON.stringify({
        projectData: editor.getProjectData(),
        ...exportPageMarkup(editor),
      }),
    });
    editor.clearDirtyCount();
    setDirty(false);
    setStatus('Borrador guardado: ' + new Date().toLocaleTimeString());
  }

  return (
    <main className={styles.workspace} aria-label="Zomak Editor">
      <EditorToolbar
        restaurant={c.restaurant?.name ?? ''}
        status={c.busy ? 'Procesando…' : dirty ? 'Cambios sin guardar' : status}
        dirty={dirty}
        device={controls.device}
        disabled={!editor || c.busy || Boolean(code)}
        busy={c.busy || Boolean(code)}
        onDevice={(device) => editor?.setDevice(device)}
        onExit={() => c.navigate('dashboard')}
        onPreview={() => {
          if (!editor) return;
          try {
            setPreview(exportPageMarkup(editor));
          } catch (error) {
            setError(errorMessage(error));
          }
        }}
        extensions={
          <button
            type="button"
            className={styles.quietButton}
            aria-pressed={Boolean(code)}
            disabled={!editor || c.busy || Boolean(code)}
            onClick={() => {
              if (editor) setCode(readProjectCode(editor));
            }}
          >
            <Icon name="code" /> Código
          </button>
        }
        onSave={() =>
          void c.run(async () => {
            await save();
            c.setToast('Borrador guardado');
          })
        }
        onPublish={() =>
          void c.run(async () => {
            await save();
            await api.post(base + '/page/publish');
            c.setToast(
              'Página publicada. Ya aparece en el directorio público.',
            );
            reload();
          })
        }
      />
      <div className={styles.workArea} hidden={Boolean(code)}>
        <EditorSidebar
          editor={editor}
          blocksMount={blocksMount}
          layersMount={layersMount}
          versions={history}
          busy={c.busy}
          aiPanel={
            <AiPanel
              editor={editor}
              selection={aiSelection}
              api={api}
              base={base}
              restaurant={restaurant}
              onApplied={() => {
                setDirty(true);
                c.setToast('Propuesta IA aplicada al borrador');
              }}
            />
          }
          onTemplate={() => {
            if (editor) insertRestaurantTemplate(editor, restaurant);
          }}
          onRestore={(id) =>
            void c.run(async () => {
              await api.post(base + '/page/history/' + id + '/restore');
              reload();
              c.setToast('Versión restaurada como borrador');
            })
          }
        />
        <EditorCanvas
          mount={canvasMount}
          controls={controls}
          ready={Boolean(editor)}
          busy={c.busy}
          error={c.error}
          onUndo={() => editor?.UndoManager.undo()}
          onRedo={() => editor?.UndoManager.redo()}
          onZoom={(zoom) => editor?.Canvas.setZoom(zoom)}
        />
        <EditorInspector
          selection={selection}
          stylesMount={stylesMount}
          traitsMount={traitsMount}
          busy={c.busy}
        />
      </div>
      {code && editor && (
        <CodeWorkspace
          editor={editor}
          initial={code}
          restaurant={restaurant}
          onCancel={() => setCode(null)}
          onApplied={() => {
            setDirty(editor.getDirtyCount() > 0);
            setCode(null);
            c.setToast('Código aplicado al borrador');
          }}
        />
      )}
      {c.toast && (
        <ConfirmationToast message={c.toast.message} tone={c.toast.tone} />
      )}
      {preview && (
        <Modal title="Vista previa del borrador" close={() => setPreview(null)}>
          <iframe
            className={styles.preview}
            sandbox=""
            referrerPolicy="no-referrer"
            title="Vista previa"
            srcDoc={pagePreview(preview, restaurant)}
          />
          <button
            type="button"
            className={styles.button}
            onClick={() => setPreview(null)}
          >
            Cerrar
          </button>
        </Modal>
      )}
    </main>
  );
}
