import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, Send, Square, Trash2 } from 'lucide-react';
import type { Editor } from 'grapesjs';
import { Modal } from '@/components/ui/Modal';
import { ApiError } from '@/lib/api-client';
import { errorMessage } from '@/lib/format';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { RestaurantPageContext } from '../../types/restaurant-widgets';
import {
  captureAiContext,
  projectFingerprint,
  validateAiProposal,
  type AiScope,
  type getAiSelection,
} from '../ai-proposal';
import workspaceStyles from './GrapesEditor.module.css';
import styles from './AiPanel.module.css';

const suggestions = [
  'Crea una página elegante para mi restaurante.',
  'Mejora la jerarquía visual y la lectura en móvil.',
  'Crea una portada clara y destaca el menú y las reservas.',
];

const apiMessages: Record<number, string> = {
  422: 'Revisa la instrucción o la selección e inténtalo de nuevo.',
  429: 'Se alcanzó el límite de solicitudes. Espera antes de volver a generar.',
  502: 'El asistente devolvió una propuesta incompleta o no válida.',
  503: 'El servicio de IA no está disponible en este momento.',
  504: 'La generación tardó demasiado. Puedes intentarlo de nuevo.',
};

const aiMessages: Record<string, string> = {
  ai_disabled:
    'Zomak AI está deshabilitada. Puedes seguir editando manualmente.',
  ai_unconfigured:
    'Zomak AI todavía no está configurada. Puedes seguir editando manualmente.',
  ai_provider_auth:
    'La configuración de Zomak AI requiere revisión. Puedes seguir editando manualmente.',
  ai_model_unavailable:
    'El modelo configurado no está disponible. Puedes seguir editando manualmente.',
  ai_private_input: 'Retira los datos sensibles de la instrucción y el estilo.',
  ai_input_limit:
    'El contexto es demasiado grande. Acorta el contenido antes de generar.',
  ai_provider_quota:
    'Gemini alcanzó su cuota. Puedes seguir editando manualmente.',
  ai_daily_limit: 'Se alcanzó el límite diario de Zomak AI.',
  ai_global_rate_limit: 'Se alcanzó el límite por minuto de Zomak AI.',
  ai_busy: 'Ya hay una generación en curso. Inténtalo en unos segundos.',
};

function generationError(failure: unknown) {
  if (!(failure instanceof ApiError))
    return 'No se pudo conectar con Gestión para generar la propuesta.';
  const codeMessage =
    failure.code && Object.hasOwn(aiMessages, failure.code)
      ? aiMessages[failure.code]
      : undefined;
  const message =
    codeMessage ||
    apiMessages[failure.status] ||
    'No se pudo generar la propuesta.';
  if (!failure.retryAfter) return message;
  const wait =
    failure.retryAfter < 60
      ? `${failure.retryAfter} s`
      : `${Math.ceil(failure.retryAfter / 60)} min`;
  return `${message} Vuelve a intentarlo en ${wait} o más.`;
}

interface Message {
  id: number;
  role: 'Tú' | 'Zomak AI';
  text: string;
}

interface Proposal extends ReturnType<typeof validateAiProposal> {
  editor: Editor;
  fingerprint: string;
  target: string;
}

export function AiPanel({
  editor,
  selection,
  api,
  base,
  restaurant,
  onApplied,
}: {
  editor: Editor | null;
  selection: ReturnType<typeof getAiSelection>;
  api: Workspace['api'];
  base: string;
  restaurant: RestaurantPageContext | null;
  onApplied: () => void;
}) {
  const [instruction, setInstruction] = useState('');
  const [style, setStyle] = useState('');
  const [scope, setScope] = useState<AiScope>('page');
  const [messages, setMessages] = useState<Message[]>([]);
  const [pending, setPending] = useState<Editor | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [outdated, setOutdated] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'preview' | 'apply' | null>(null);
  const flight = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const tail = useRef<HTMLDivElement>(null);
  const waiting = Boolean(pending && pending === editor);
  const stale = Boolean(proposal && (outdated || proposal.editor !== editor));
  const requiresSelection = scope === 'component' && !selection;

  useEffect(
    () => () => {
      flight.current?.abort();
      flight.current = null;
    },
    [editor],
  );

  useEffect(() => {
    if (!editor || !proposal || proposal.editor !== editor) return;
    const update = () =>
      setOutdated(projectFingerprint(editor) !== proposal.fingerprint);
    editor.on('update undo redo project:load', update);
    return () => {
      editor.off('update undo redo project:load', update);
    };
  }, [editor, proposal]);

  useEffect(() => {
    tail.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, waiting]);

  function addMessage(role: Message['role'], text: string) {
    const id = sequence.current++;
    setMessages((items) => [...items, { id, role, text }]);
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || flight.current || !instruction.trim() || requiresSelection)
      return;
    setError('');
    let context: ReturnType<typeof captureAiContext>;
    try {
      context = captureAiContext(
        editor,
        scope,
        instruction.trim(),
        style.trim(),
      );
    } catch (failure) {
      setError(errorMessage(failure));
      return;
    }
    const controller = new AbortController();
    flight.current = controller;
    setPending(editor);
    setProposal(null);
    setOutdated(false);
    setInstruction('');
    addMessage('Tú', context.request.instruction);

    let response: unknown;
    try {
      response = await api.request<unknown>(base + '/page/ai/proposals', {
        method: 'POST',
        body: JSON.stringify(context.request),
        signal: controller.signal,
      });
    } catch (failure) {
      if (flight.current !== controller) return;
      flight.current = null;
      setPending(null);
      const message = generationError(failure);
      setError(message);
      addMessage('Zomak AI', message);
      return;
    }
    if (flight.current !== controller) return;
    flight.current = null;
    setPending(null);
    try {
      const validated = validateAiProposal(
        editor,
        context,
        response,
        restaurant,
      );
      setProposal({
        ...validated,
        editor,
        fingerprint: context.fingerprint,
        target: context.selected?.label ?? 'Página completa',
      });
      addMessage('Zomak AI', validated.summary);
    } catch (failure) {
      const message = errorMessage(failure);
      setError(message);
      addMessage('Zomak AI', message);
    }
  }

  function cancel() {
    flight.current?.abort();
    flight.current = null;
    setPending(null);
    addMessage(
      'Zomak AI',
      'Espera cancelada. La generación puede continuar en el servidor.',
    );
  }

  function checkCurrent() {
    if (
      proposal &&
      editor === proposal.editor &&
      projectFingerprint(editor) === proposal.fingerprint
    )
      return true;
    setOutdated(true);
    setDialog(null);
    setError('El borrador cambió desde el envío. Genera otra propuesta.');
    return false;
  }

  function apply() {
    if (!proposal || !checkCurrent()) return;
    try {
      proposal.prepared.apply(true);
      setProposal(null);
      addMessage('Zomak AI', 'Propuesta aplicada al borrador.');
      onApplied();
    } catch (failure) {
      setError(errorMessage(failure));
      setProposal(null);
    } finally {
      setDialog(null);
    }
  }

  return (
    <div className={styles.panel}>
      <div className={workspaceStyles.paneHeader}>
        <h2>Zomak AI</h2>
        {waiting && (
          <button
            type="button"
            className={workspaceStyles.button}
            onClick={cancel}
          >
            <Square size={14} /> Cancelar espera
          </button>
        )}
      </div>
      <div
        className={styles.conversation}
        role="log"
        aria-label="Conversación con Zomak AI"
      >
        {messages.length === 0 && (
          <div className={styles.suggestions}>
            {suggestions.map((text) => (
              <button
                type="button"
                key={text}
                className={styles.suggestion}
                onClick={() => setInstruction(text)}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        {messages.map(({ id, role, text }) => (
          <div className={styles.message} key={id}>
            <strong>{role}</strong>
            <p>{text}</p>
          </div>
        ))}
        {waiting && (
          <p role="status" className={styles.meta}>
            Generando propuesta…
          </p>
        )}
        <div ref={tail} />
      </div>
      {proposal && (
        <div className={styles.proposal} aria-label="Propuesta de diseño">
          <strong>Propuesta · {proposal.target}</strong>
          {stale && (
            <p role="status">El borrador cambió. Genera otra propuesta.</p>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={workspaceStyles.button}
              disabled={stale}
              onClick={() => checkCurrent() && setDialog('preview')}
            >
              <Eye size={14} /> Previsualizar
            </button>
            <button
              type="button"
              className={workspaceStyles.primaryButton}
              disabled={stale}
              onClick={() => checkCurrent() && setDialog('apply')}
            >
              Aplicar
            </button>
            <button
              type="button"
              className={workspaceStyles.quietButton}
              onClick={() => {
                setProposal(null);
                addMessage('Zomak AI', 'Propuesta descartada.');
              }}
            >
              <Trash2 size={14} /> Descartar
            </button>
          </div>
        </div>
      )}
      <form className={styles.form} onSubmit={(event) => void generate(event)}>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <p className={styles.meta}>
          Parte del diseño y las instrucciones se envían a Gemini. Usa solo
          datos ficticios o públicos.
        </p>
        <label>
          Alcance
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value as AiScope)}
            disabled={waiting}
          >
            <option value="page">Página completa</option>
            <option value="component" disabled={!selection}>
              Componente seleccionado
            </option>
          </select>
        </label>
        {scope === 'component' && (
          <p className={styles.meta}>
            {selection?.label ?? 'Selecciona un componente publicable.'}
          </p>
        )}
        <label>
          Estilo (opcional)
          <input
            value={style}
            onChange={(event) => setStyle(event.target.value)}
            maxLength={500}
            placeholder="Ej. Editorial cálido"
            disabled={waiting}
          />
        </label>
        <label>
          Instrucciones
          <textarea
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            maxLength={3000}
            placeholder="Ej. Quiero una página elegante para mi restaurante"
            disabled={waiting}
            rows={3}
          />
        </label>
        <button
          type="submit"
          className={workspaceStyles.primaryButton}
          disabled={
            waiting || !editor || !instruction.trim() || requiresSelection
          }
        >
          <Send size={14} /> Generar propuesta
        </button>
      </form>
      {dialog === 'preview' && proposal && (
        <Modal
          title="Vista previa de la propuesta"
          close={() => setDialog(null)}
        >
          <iframe
            className={workspaceStyles.preview}
            title="Vista previa de Zomak AI"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={proposal.prepared.preview}
          />
          <button
            className={workspaceStyles.button}
            type="button"
            onClick={() => setDialog(null)}
          >
            Cerrar vista previa
          </button>
        </Modal>
      )}
      {dialog === 'apply' && proposal && (
        <Modal
          title="Aplicar propuesta al borrador"
          close={() => setDialog(null)}
        >
          <p>
            {proposal.target} se actualizará en el editor. Puedes deshacer el
            cambio.
          </p>
          {proposal.prepared.replacements > 0 && (
            <p>
              La propuesta reemplaza o elimina {proposal.prepared.replacements}{' '}
              componentes.
            </p>
          )}
          <div className={styles.actions}>
            <button
              className={workspaceStyles.button}
              type="button"
              onClick={() => setDialog(null)}
            >
              Volver a la propuesta
            </button>
            <button
              className={workspaceStyles.primaryButton}
              type="button"
              onClick={apply}
            >
              Confirmar aplicación
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
