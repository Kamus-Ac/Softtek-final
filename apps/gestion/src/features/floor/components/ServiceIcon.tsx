import { Icon } from 'lucide-react';
import { serviceIconNode } from '../service-icons';

export function ServiceIcon({ kind }: { kind: string }) {
  return (
    <Icon
      iconNode={serviceIconNode(kind).map(([tag, attributes], index) => [
        tag,
        { ...attributes, key: index },
      ])}
      size={16}
      aria-hidden="true"
    />
  );
}
