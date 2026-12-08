import type { Role, User } from '@/types/domain';

const staff: Role[] = ['mesero', 'cocina'];
const staffAndManagers: Role[] = [...staff, 'gerente'];
const teamRoles: Partial<Record<Role, Role[]>> = {
  platform_admin: [...staffAndManagers, 'owner'],
  owner: staffAndManagers,
  gerente: staff,
};

export const managedRoles = (role: Role) => teamRoles[role] ?? [];

export function canDeactivate(actor: User, target: User, team: User[]) {
  return (
    target.active &&
    actor.id !== target.id &&
    target.role !== 'owner' &&
    managedRoles(actor.role).includes(target.role) &&
    (target.role !== 'gerente' ||
      team.some(
        (user) =>
          user.id !== target.id &&
          user.active &&
          (user.role === 'gerente' || user.role === 'owner'),
      ))
  );
}
