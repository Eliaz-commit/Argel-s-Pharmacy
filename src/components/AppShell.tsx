"use client";
import { ChartColumn, ClipboardCheck, Cross, HardDrive, LogOut, PackageMinus, PackagePlus, Pill, ShoppingCart, TriangleAlert, UserCog, UsersRound, type LucideIcon, } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOutAction } from "@/lib/actions/auth";
import { can, type Permission } from '@/lib/permissions';
import type { Actor } from '@/lib/auth';
type NavItem = {
    href: string;
    label: string;
    Icon: LucideIcon;
    owner?: boolean;
    permission?: Permission;
};
const NAV: NavItem[] = [
    { href: "/", label: "Sell", Icon: ShoppingCart },
    { href: "/items", label: "Items", Icon: Pill },
    { href: "/receive", label: "Receive", Icon: PackagePlus,permission:'purchase_create' },
    { href: "/count", label: "Count", Icon: ClipboardCheck,permission:'inventory_count' },
    { href: '/customers',label:'Customers',Icon:UsersRound,permission:'customers' },
    { href: '/suppliers',label:'Suppliers',Icon:PackagePlus,permission:'suppliers' },
    { href: '/finance',label:'Income / expense',Icon:ChartColumn,permission:'income_expense' },
    { href: "/alerts", label: "Alerts", Icon: TriangleAlert },
    { href: "/owner/day", label: "Daily report", Icon: UsersRound,permission:'daily_report' },
    { href: "/reports/summary", label: "Historical report", Icon: ChartColumn,permission:'historical_report' },
    { href: "/write-off", label: "Write-off", Icon: PackageMinus, owner: true },
    { href: "/users", label: "Staff", Icon: UserCog, owner: true },
    { href: "/backup", label: "Backup", Icon: HardDrive, owner: true },
];
const active = (path: string, href: string) => (href === "/" ? path === "/" || path.startsWith("/sales") : path.startsWith(href));
function NavLink({ n, path, className }: {
    n: NavItem;
    path: string;
    className: string;
}) {
    const props = { href: n.href, className, "aria-current": active(path, n.href) ? ("page" as const) : undefined };
    const body = <><n.Icon aria-hidden className="size-5 shrink-0"/>{n.label}</>;
    // Owner pages are separate phone pages: plain links so their offline copy works (research decision 6).
    return n.href.startsWith("/owner/") ? <a {...props}>{body}</a> : <Link {...props}>{body}</Link>;
}
type Props = {
    user: Actor;
    store: string;
    banner: string | null;
    children: React.ReactNode;
};
export function AppShell({ user, store, banner, children }: Props) {
    const path = usePathname();
    const owner = user.role === "owner";
    const nav = NAV.filter((n) => (!n.owner||owner)&&(!n.permission||can(user,n.permission)));
    const signOut = (<form action={signOutAction}>
      <button className="flex min-h-12 items-center gap-2 rounded-xl px-3 font-medium text-body hover:bg-sunken hover:text-ink">
        <LogOut aria-hidden className="size-5"/>
        Sign out
      </button>
    </form>);
    const logo = (<span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-white">
      <Cross aria-hidden className="size-5" fill="currentColor"/>
    </span>);
    return (<div className="min-h-dvh md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-card md:flex print:hidden">
        <Link href="/" className="flex items-center gap-3 px-5 py-5">
          {logo}
          <span className="font-display text-lg leading-tight font-bold text-ink">{store}</span>
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3">
          {nav.map((n, i) => (<div key={n.href}>
              {n.owner && !nav[i - 1]?.owner && <p className="mt-4 mb-1 px-3 text-xs font-semibold tracking-wide text-muted uppercase">Owner</p>}
              <NavLink n={n} path={path} className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium text-body hover:bg-sunken hover:text-ink aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand"/>
            </div>))}
        </nav>
        <div className="border-t border-line p-3">
          <p className="px-3 pt-1 pb-2 text-sm text-muted">Signed in as <strong className="text-ink">{user.name}</strong></p>
          {signOut}
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-line bg-card md:hidden print:hidden">
          <div className="flex items-center justify-between gap-3 px-4 pt-2">
            <Link href="/" className="flex min-w-0 items-center gap-2">
              {logo}
              <span className="truncate font-display font-bold text-ink">{store}</span>
            </Link>
            <div className="flex items-center gap-1">
              <span className="max-w-[8rem] truncate text-sm text-muted">{user.name}</span>
              {signOut}
            </div>
          </div>
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-2 pb-2 [scrollbar-width:none]">
            {nav.map((n) => (<NavLink key={n.href} n={n} path={path} className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium whitespace-nowrap text-body aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand"/>))}
          </nav>
        </header>

        {banner && (<div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-danger px-4 py-3 font-medium text-white md:px-8 print:hidden">
            <TriangleAlert aria-hidden className="size-5 shrink-0"/>
            <span>{banner}</span>
            {owner && <Link href="/backup" className="font-bold underline underline-offset-2">Fix backups</Link>}
          </div>)}

        <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>);
}
