import type { InputHTMLAttributes, ReactNode } from 'react';
import { labels } from '@/config/navigation';
export function Field({
  label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}
export function Panel({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <div className="actions">{actions}</div>
      </div>
      {children}
    </section>
  );
}
export function Status({ value }: { value: string }) {
  return <span className={'tag ' + value}>{labels[value] || value}</span>;
}
export function Empty() {
  return <p className="empty">No hay registros todavía.</p>;
}
