import type { Actor } from './auth';
export const PERMISSION_GROUPS = [
  { label: 'Operations & inventory', items: [
    ['customers', 'Customers'], ['products_write', 'Add / update products'], ['products_delete', 'Product deletion'],
    ['suppliers', 'Suppliers'], ['inventory_count', 'Inventory count'],
  ] },
  { label: 'Purchasing & POS', items: [
    ['purchase_full', 'Purchase invoice — full authority'], ['purchase_create', 'Purchase invoice — creation'], ['sales_discount', 'Sales discount'],
  ] },
  { label: 'Reports & financials', items: [
    ['income_expense', 'Income / expense'], ['daily_report', 'Daily report'], ['historical_report', 'Historical report'], ['report_turnover', 'Seeing turnover in reports'],
  ] },
] as const;
export type Permission = typeof PERMISSION_GROUPS[number]['items'][number][0];
export type Permissions = Partial<Record<Permission, boolean>>;
export const PERMISSION_KEYS = PERMISSION_GROUPS.flatMap(g => g.items.map(i => i[0]));
export function parsePermissions(value: unknown): Permissions {
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return {}; } }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(PERMISSION_KEYS.map(k => [k, (value as Record<string, unknown>)[k] === true]));
}
export function can(actor: Pick<Actor, 'role' | 'permissions'> | null | undefined, permission: Permission): boolean {
  return !!actor && (actor.role === 'owner' || actor.permissions?.[permission] === true ||
    permission === 'purchase_create' && actor.permissions?.purchase_full === true);
}
export class PermissionError extends Error { constructor() { super('You do not have permission to do this. Ask the owner to update your access.'); } }
export function assertPermission(actor: Actor, permission: Permission) {
  if (!can(actor, permission)) throw new PermissionError();
}
export function canReport(actor:Actor,from:string,to:string,today:string){
 return from<=to&&to<=today&&(from===today||can(actor,'historical_report'))&&(to<today||can(actor,'daily_report'));
}
