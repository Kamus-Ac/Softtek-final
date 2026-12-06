import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from 'grapesjs';
import { errorMessage } from '@/lib/format';
import { preparePageCode } from '../page-code';
import type { PageCode } from '../page-export';
import type { RestaurantPageContext } from '../../types/restaurant-widgets';
import workspace from './GrapesEditor.module.css';
import styles from './CodeWorkspace.module.css';

type Language = keyof PageCode;
type Setup = typeof import('./code-workspace-setup');
type CodeMirrorEditor = ReturnType<Setup['mountCodeEditor']>;

function CodeField({
  setup,
  language,
  initial,
  value,
  active,
  onChange,
}: {
  setup: Setup;
  language: Language;
  initial: string;
  value: string;
  active: boolean;
  onChange: (language: Language, text: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<CodeMirrorEditor | null>(null);
  const syncing = useRef(false);

  useEffect(() => {
    const panel = host.current;
    if (!panel || !textarea.current) return;
    const input = setup.mountCodeEditor(textarea.current, language);
    mirror.current = input;
    input
      .getInputField()
      .setAttribute('aria-label', `Código ${language.toUpperCase()}`);
    input.setValue(initial);
    input.clearHistory();
    const reportChange = () => {
      if (!syncing.current) onChange(language, input.getValue());
    };
    input.on('change', reportChange);
    const resize = new ResizeObserver(() => {
      if (!panel.hidden) input.refresh();
    });
    resize.observe(panel);
    return () => {
      resize.disconnect();
      input.off('change', reportChange);
      input.toTextArea();
      mirror.current = null;
    };
  }, [setup, initial, language, onChange]);

  useEffect(() => {
    const input = mirror.current;
    if (input && input.getValue() !== value) {
      const cursor = input.getCursor();
      syncing.current = true;
      try {
        input.setValue(value);
      } finally {
        syncing.current = false;
      }
      input.setCursor(cursor);
      input.focus();
    }
  }, [value]);

  useEffect(() => {
    if (active) mirror.current?.refresh();
  }, [active]);

  return (
    <div
      className={styles.codeField}
      aria-label={language.toUpperCase()}
      ref={host}
      hidden={!active}
    >
      <textarea ref={textarea} />
    </div>
  );
}

interface WorkspaceProps {
  editor: Editor;
  initial: PageCode;
  restaurant: RestaurantPageContext | null;
  onCancel: () => void;
  onApplied: () => void;
}

export function CodeWorkspace(props: WorkspaceProps) {
  const { initial, onCancel } = props;
  const [ready, setReady] = useState<{
    setup: Setup;
    baseline: PageCode;
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void import('./code-workspace-setup')
      .then(async (setup) => {
        const [html, css] = await Promise.allSettled([
          setup.formatCode('html', initial.html),
          setup.formatCode('css', initial.css),
        ]);
        if (active)
          setReady({
            setup,
            baseline: {
              html: html.status === 'fulfilled' ? html.value : initial.html,
              css: css.status === 'fulfilled' ? css.value : initial.css,
            },
          });
      })
      .catch(() => {
        if (active) setError('No se pudo cargar el editor de código.');
      });
    return () => {
      active = false;
    };
  }, [initial]);

  if (ready) return <CodeSession {...props} {...ready} />;
  return (
    <section className={styles.codeWorkspace} aria-label="Modo Código">
      <div className={styles.codeToolbar}>
        <span role={error ? 'alert' : 'status'}>
          {error || 'Preparando el código…'}
        </span>
        <button
          type="button"
          className={workspace.quietButton}
          onClick={onCancel}
        >
          Cancelar
        </button>
      </div>
    </section>
  );
}

function CodeSession({
  editor,
  initial,
  restaurant,
  setup,
  baseline,
  onCancel,
  onApplied,
}: WorkspaceProps & { setup: Setup; baseline: PageCode }) {
  const [language, setLanguage] = useState<Language>('html');
  const [draft, setDraft] = useState(baseline);
  const [preview, setPreview] = useState<{
    markup: string;
    draft: PageCode;
  } | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<ReturnType<
    typeof preparePageCode
  > | null>(null);
  const [formatting, setFormatting] = useState(false);
  const [split, setSplit] = useState(50);
  const [resizing, setResizing] = useState(false);
  const dirty = draft.html !== baseline.html || draft.css !== baseline.css;

  const change = useCallback((field: Language, text: string) => {
    setDraft((value) => ({ ...value, [field]: text }));
    setError('');
    setPending(null);
  }, []);

  const prepareDraft = useCallback(
    () =>
      preparePageCode(
        editor,
        {
          html: draft.html === baseline.html ? initial.html : draft.html,
          css: draft.css === baseline.css ? initial.css : draft.css,
        },
        restaurant,
      ),
    [editor, draft, baseline, initial, restaurant],
  );

  useEffect(() => {
    if (!preview || preview.draft === draft) return;
    const refresh = window.setTimeout(() => {
      try {
        setPreview({ markup: prepareDraft().preview, draft });
        setPreviewError('');
      } catch {
        setPreviewError('Se muestra la última vista previa válida.');
      }
    }, 250);
    return () => window.clearTimeout(refresh);
  }, [draft, prepareDraft, preview]);

  async function formatActive() {
    const field = language;
    const source = draft[field];
    setFormatting(true);
    setError('');
    try {
      const formatted = await setup.formatCode(field, source);
      setDraft((value) =>
        value[field] === source ? { ...value, [field]: formatted } : value,
      );
      setPending(null);
    } catch (failure) {
      setError('No se pudo formatear el código. ' + errorMessage(failure));
    } finally {
      setFormatting(false);
    }
  }

  function validate(action: 'preview' | 'apply' | 'export') {
    setError('');
    try {
      const prepared = prepareDraft();
      if (action === 'preview') {
        setPreview({ markup: prepared.preview, draft });
        setPreviewError('');
      } else if (action === 'export') {
        const blob = new Blob([draft[language]], {
          type: `text/${language};charset=utf-8`,
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `pagina.${language}`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (prepared.replacements) {
        setPending(prepared);
      } else {
        prepared.apply();
        onApplied();
      }
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  const resizeTo = (percent: number) =>
    setSplit(Math.max(20, Math.min(80, percent)));

  function confirm() {
    if (!pending) return;
    try {
      pending.apply(true);
      onApplied();
    } catch (failure) {
      setPending(null);
      setError(errorMessage(failure));
    }
  }

  return (
    <section className={styles.codeWorkspace} aria-label="Modo Código">
      <header className={styles.codeToolbar}>
        <div role="group" aria-label="Lenguaje" className={styles.languages}>
          {(['html', 'css'] as const).map((field) => (
            <button
              type="button"
              key={field}
              className={workspace.quietButton}
              aria-pressed={language === field}
              onClick={() => setLanguage(field)}
            >
              {field.toUpperCase()}
            </button>
          ))}
        </div>
        <span className={styles.codeStatus} data-dirty={dirty} role="status">
          {dirty ? 'Cambios pendientes' : 'Sin cambios pendientes'}
        </span>
        <button
          type="button"
          className={workspace.quietButton}
          disabled={formatting}
          onClick={() => void formatActive()}
        >
          Formatear código
        </button>
        <button
          type="button"
          className={workspace.quietButton}
          onClick={() => validate('preview')}
        >
          Vista previa del código
        </button>
        <button
          type="button"
          className={workspace.button}
          onClick={() => validate('export')}
        >
          Exportar {language.toUpperCase()}
        </button>
        <button
          type="button"
          className={workspace.quietButton}
          onClick={onCancel}
        >
          Cancelar
        </button>
        <button
          type="button"
          className={workspace.primaryButton}
          onClick={() => validate('apply')}
          disabled={!dirty || Boolean(pending)}
        >
          Aplicar cambios
        </button>
      </header>

      {error && (
        <p className={styles.message} role="alert">
          {error}
        </p>
      )}
      {pending && (
        <div
          className={styles.message}
          role="group"
          aria-label="Confirmar reemplazo"
        >
          <p role="alert">
            Se reemplazarán o eliminarán {pending.replacements} componentes. Sus
            ajustes del editor podrían perderse.
          </p>
          <button
            type="button"
            className={workspace.button}
            onClick={() => setPending(null)}
          >
            Seguir editando
          </button>
          <button
            type="button"
            className={workspace.primaryButton}
            onClick={confirm}
          >
            Aplicar y reemplazar
          </button>
        </div>
      )}

      <div
        className={styles.codeBody}
        data-preview={Boolean(preview)}
        data-resizing={resizing}
        style={
          preview
            ? {
                gridTemplateColumns: `minmax(0, ${split}fr) 8px minmax(0, ${100 - split}fr)`,
              }
            : undefined
        }
      >
        <div className={styles.fields}>
          <CodeField
            setup={setup}
            language="html"
            initial={baseline.html}
            value={draft.html}
            active={language === 'html'}
            onChange={change}
          />
          <CodeField
            setup={setup}
            language="css"
            initial={baseline.css}
            value={draft.css}
            active={language === 'css'}
            onChange={change}
          />
        </div>
        {preview && (
          <div
            className={styles.splitter}
            role="separator"
            tabIndex={0}
            aria-label="Ancho del editor de código"
            aria-orientation="vertical"
            aria-valuemin={20}
            aria-valuemax={80}
            aria-valuenow={Math.round(split)}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              setResizing(true);
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId))
                return;
              const bounds =
                event.currentTarget.parentElement?.getBoundingClientRect();
              if (bounds?.width)
                resizeTo((100 * (event.clientX - bounds.left)) / bounds.width);
            }}
            onLostPointerCapture={() => setResizing(false)}
            onKeyDown={(event) => {
              const next = {
                ArrowLeft: split - 5,
                ArrowRight: split + 5,
                Home: 20,
                End: 80,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              resizeTo(next);
            }}
          />
        )}
        {preview && (
          <div className={styles.previewPane}>
            <div className={styles.previewHeader}>
              <strong>Vista previa</strong>
              {previewError && <span role="status">{previewError}</span>}
              <button
                type="button"
                className={workspace.quietButton}
                onClick={() => {
                  setPreview(null);
                  setPreviewError('');
                }}
              >
                Cerrar vista previa
              </button>
            </div>
            <iframe
              title="Vista previa del código"
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={preview.markup}
            />
          </div>
        )}
      </div>
    </section>
  );
}
