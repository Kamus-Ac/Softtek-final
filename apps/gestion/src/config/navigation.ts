import type { Role, Tab } from '@/types/domain';
export const labels: Record<string, string> = {
  free: 'Libre',
  occupied: 'Ocupada',
  ordered: 'Con pedido',
  waiting: 'Sin atender',
  bill: 'Cuenta',
  new: 'Nuevo',
  preparing: 'Preparando',
  ready: 'Listo',
  served: 'Entregado',
  paid: 'Pagado',
  cancelled: 'Cancelado',
  confirmed: 'Confirmada',
  arrived: 'Llegó',
  completed: 'Completada',
  gerente: 'Gerente',
  mesero: 'Mesero',
  cocina: 'Cocina',
  platform_admin: 'Administrador',
};
export const manager = (role: Role) =>
  ['gerente', 'platform_admin'].includes(role);
export const service = (role: Role) =>
  ['gerente', 'platform_admin', 'mesero'].includes(role);
export const kitchen = (role: Role) =>
  ['gerente', 'platform_admin', 'cocina'].includes(role);
export function tabsFor(role: Role): [Tab, string][] {
  return [
    ...(role === 'platform_admin' ? [['restaurants', 'Restaurantes']] : []),
    ...(manager(role) ? [['dashboard', 'Resumen']] : []),
    ['floor', 'Mesas'],
    ['orders', 'Pedidos'],
    ['kitchen', 'Cocina'],
    ...(service(role)
      ? [
          ['reservations', 'Reservas'],
          ['alerts', 'Alertas'],
        ]
      : []),
    ...(manager(role)
      ? [
          ['products', 'Menú'],
          ['vision', 'Visión y zonas'],
          ['page', 'Página digital'],
          ['reports', 'Reportes'],
          ['mail', 'Correos demo'],
          ['users', 'Equipo'],
          ['settings', 'Configuración'],
        ]
      : []),
  ] as [Tab, string][];
}
export const initialTab = (role: Role): Tab =>
  role === 'cocina'
    ? 'kitchen'
    : role === 'mesero'
      ? 'floor'
      : role === 'platform_admin'
        ? 'restaurants'
        : 'dashboard';
