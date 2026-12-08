import type { Workspace } from './hooks/use-workspace';
import type { Tab, WorkspaceData } from '@/types/domain';
import type { SkeletonShape } from '@/components/ui/Feedback';

const sections: Partial<
  Record<
    Tab,
    {
      source: keyof WorkspaceData;
      name: string;
      title: string;
      description: string;
      shape: SkeletonShape;
    }
  >
> = {
  orders: {
    source: 'orders',
    name: 'los pedidos',
    title: 'Consultando pedidos',
    description: 'Estamos recuperando el estado de las comandas y sus cuentas.',
    shape: 'list',
  },
  kitchen: {
    source: 'orders',
    name: 'los tickets de cocina',
    title: 'Preparando el tablero de Cocina',
    description: 'Estamos recuperando los tickets y su avance por estación.',
    shape: 'kanban',
  },
  reservations: {
    source: 'reservations',
    name: 'la agenda de reservas',
    title: 'Consultando la agenda de reservas',
    description:
      'Estamos recuperando los horarios, las mesas y el estado de cada reserva.',
    shape: 'calendar',
  },
  products: {
    source: 'products',
    name: 'los productos del menú',
    title: 'Consultando el menú',
    description:
      'Estamos recuperando los productos y los precios configurados en el menú.',
    shape: 'list',
  },
  users: {
    source: 'users',
    name: 'el equipo del restaurante',
    title: 'Consultando el equipo',
    description: 'Estamos recuperando las cuentas de acceso y sus roles.',
    shape: 'list',
  },
  mail: {
    source: 'mail',
    name: 'la bandeja de correos',
    title: 'Consultando la bandeja de correos',
    description:
      'Estamos recuperando los mensajes generados por el restaurante.',
    shape: 'list',
  },
};

export function workspaceQuery(c: Workspace) {
  const section = sections[c.tab];
  return (
    section && { ...section, hasData: c.data[section.source] !== undefined }
  );
}
