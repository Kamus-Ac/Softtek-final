import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import styles from './Vision.module.css';

export function VisionPanel({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <section className={styles.panel} aria-labelledby={heading}>
      <header className={styles.panelHeader}>
        <h2 id={heading}>
          <Icon aria-hidden />
          {title}
        </h2>
      </header>
      <div className={styles.panelBody}>{children}</div>
    </section>
  );
}
