import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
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
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <h2>
          <Icon aria-hidden />
          {title}
        </h2>
      </header>
      <div className={styles.panelBody}>{children}</div>
    </section>
  );
}
