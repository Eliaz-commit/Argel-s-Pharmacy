import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { expiryLists, lowStock, type ExpiryRow } from "@/lib/reports";
import { requireOwner } from "@/lib/session";
import { fmtDate } from "@/lib/time";
import { Badge, type Tone } from "@/components/Badge";
import { Card, Stat } from "@/components/Card";
import { linkClass } from "@/components/styles";
export const metadata: Metadata = { title: "Alerts" };
function Section({ title, count, tone, children }: {
    title: string;
    count: number;
    tone: Tone;
    children: React.ReactNode;
}) {
    return (<Card className="py-3">
      <h2 className="flex items-center gap-2 py-2 text-lg font-bold">{title} <Badge tone={count ? tone : "ok"}>{count}</Badge></h2>
      {count ? children : <p className="pb-2 text-muted">None.</p>}
    </Card>);
}
const Batches = ({ rows }: {
    rows: ExpiryRow[];
}) => rows.map((r) => (<Stat key={r.id} label={<span>
      <a href={`/items/${r.item_id}`} className={linkClass}>{r.brand_name} {r.strength_form}</a> · {r.lot_no}
      <span className="block text-sm text-muted">
        {fmtDate(r.expiry_date)} · {r.days_left < 0 ? `${-r.days_left} days ago` : `${r.days_left} days left`}
      </span>
    </span>}>
    <strong className="text-ink">{r.qty}</strong>
  </Stat>));
export default async function OwnerAlertsPage() {
    await requireOwner();
    const db = getDb();
    const { expired, expiring } = (await expiryLists(db));
    const low = (await lowStock(db));
    return (<>
      <h1 className="mb-4 text-2xl font-bold">Alerts</h1>
      <div className="flex flex-col gap-4">
        <Section title="Expired: do not sell" count={expired.length} tone="expired"><Batches rows={expired}/></Section>
        <Section title="Expiring soon" count={expiring.length} tone="expiring"><Batches rows={expiring}/></Section>
        <Section title="Low stock" count={low.length} tone="low">
          {low.map((i) => (<Stat key={i.id} label={<a href={`/items/${i.id}`} className={linkClass}>{i.brand_name} {i.strength_form}</a>}>
              <strong className="text-ink">{i.qty}</strong> <span className="text-muted">/ reorder at {i.reorder_level}</span>
            </Stat>))}
        </Section>
      </div>
    </>);
}
