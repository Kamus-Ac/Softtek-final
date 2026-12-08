import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

const icons = {
  error: CircleAlert,
  warning: TriangleAlert,
  info: Info,
  success: CircleCheck,
};

export function Notice({
  title,
  children,
  tone = 'info',
  action,
}: {
  title: string;
  children?: ReactNode;
  tone?: keyof typeof icons;
  action?: { label: string; onClick: () => void };
}) {
  const Icon = icons[tone];
  return (
    <div className="workspace-notice" data-tone={tone}>
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <div
        className="workspace-notice-copy"
        role={
          tone === 'error' ? 'alert' : tone === 'warning' ? 'status' : undefined
        }
      >
        <strong>{title}</strong>
        {children && <div>{children}</div>}
      </div>
      {action && (
        <button
          type="button"
          className="workspace-notice-action"
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export type SkeletonShape =
  'list' | 'cards' | 'calendar' | 'chart' | 'canvas' | 'kanban' | 'workspace';
const skeletons: Record<SkeletonShape, number> = {
  list: 3,
  cards: 4,
  calendar: 28,
  chart: 12,
  canvas: 1,
  kanban: 3,
  workspace: 3,
};

export function LoadingState({
  title,
  description,
  shape,
}: {
  title: string;
  description?: string;
  shape?: SkeletonShape;
}) {
  return (
    <div className="workspace-loading" data-loading-state>
      <div className="workspace-loading-copy" role="status">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
      </div>
      {shape && (
        <div
          className="workspace-skeleton"
          data-shape={shape}
          aria-hidden="true"
        >
          {Array.from({ length: skeletons[shape] }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      )}
    </div>
  );
}

export function ConfirmationToast({
  message,
  tone = 'success',
}: {
  message: string;
  tone?: 'success' | 'warning' | 'info';
}) {
  const Icon = icons[tone];
  return (
    <div
      id="toast"
      className="toast workspace-toast"
      data-tone={tone}
      role="status"
    >
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
