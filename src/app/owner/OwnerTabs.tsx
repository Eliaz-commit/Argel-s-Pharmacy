"use client";
import { CalendarDays, Package, ShoppingCart, TriangleAlert } from "lucide-react";
import { usePathname } from "next/navigation";
import type { Actor } from '@/lib/auth';import { can } from '@/lib/permissions';
const TABS = [
    { href: "/owner/day", label: "Day", Icon: CalendarDays },
    { href: "/owner/stock", label: "Stock", Icon: Package },
    { href: "/owner/alerts", label: "Alerts", Icon: TriangleAlert },
    { href: "/", label: "Full app", Icon: ShoppingCart },
];
/** Bottom tab bar. Plain links (full page loads) so each page's offline copy works (research decision 6). */
export function OwnerTabs({user}:{user:Actor}) {
    const path = usePathname();
    return (<nav aria-label="Owner" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] print:hidden">
      <div className="mx-auto grid max-w-xl grid-flow-col auto-cols-fr">
        {TABS.filter(t=>t.href==='/'||t.href==='/owner/day'?t.href==='/'||can(user,'daily_report'):user.role==='owner').map(({ href, label, Icon }) => (<a key={href} href={href} aria-current={path === href ? "page" : undefined} className="flex min-h-16 flex-col items-center justify-center gap-1 text-sm font-medium text-body aria-[current=page]:text-brand">
            <Icon aria-hidden className="size-6"/>
            {label}
          </a>))}
      </div>
    </nav>);
}
