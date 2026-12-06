import { notFound,forbidden } from "next/navigation";
import { Printer } from "lucide-react";
import { voidSaleAction } from "@/lib/actions/sell";
import { getDb } from "@/lib/db";
import { formatPesos } from "@/lib/money";
import { getSale, saleLines,canViewSale } from "@/lib/sales";
import { requireUser } from "@/lib/session";
import { fmt, fmtDate } from "@/lib/time";
import { Badge } from "@/components/Badge";
import { Banner } from "@/components/Banner";
import { Card, PageHeader, Stat } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
import { buttonClass } from "@/components/styles";
import { Table } from "@/components/Table";
export const generateMetadata = async ({ params }: {
    params: Promise<{
        id: string;
    }>;
}) => ({ title: `Sale #${(await params).id}` });
export default async function SalePage({ params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    const user = await requireUser();
    const db = getDb();
    const sale = (await getSale(db, Number((await params).id)));
    if (!sale)
        notFound();
    if(!canViewSale(user,sale))forbidden();
    const lines = (await saleLines(db, sale.id));
    return (<div className="max-w-4xl">
      <PageHeader title={<>Sale #{sale.id} {sale.voided_at && <Badge tone="expired">Voided</Badge>}</>} sub={<>{fmt(sale.sold_at)} · Cashier: <strong className="text-ink">{sale.cashier}</strong>
          {sale.rx_confirmed ? <> · <Badge tone="rx">Prescription checked</Badge></> : null}</>}>
        <a href={`/sales/${sale.id}/slip`} target="_blank" rel="noopener" className={buttonClass("secondary")}>
          <Printer aria-hidden className="size-5"/>Print slip
        </a>
      </PageHeader>

      {sale.voided_at && (<Banner className="mb-6">Voided by {sale.voided_by_name} on {fmt(sale.voided_at)}. Reason: {sale.void_reason}</Banner>)}

      <Table className="mb-6">
        <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Price</th><th className="num">Total</th><th>Taken from batch</th></tr></thead>
        <tbody>
          {lines.map((l) => (<tr key={l.id}>
              <td className="font-medium text-ink">{l.brand_name} {l.strength_form}</td>
              <td className="num">{l.qty}</td>
              <td className="num">{formatPesos(l.unit_price_centavos)}</td>
              <td className="num">{formatPesos(l.line_total_centavos)}</td>
              <td>
                <ul className="space-y-1">
                  {l.batches.map((b, i) => (<li key={i}>
                      {b.lot_no}: {b.qty}
                      {b.expiry_date && <span className="text-muted"> (exp. {fmtDate(b.expiry_date)})</span>}
                      {b.override_name && <div><Badge tone="expiring">Approved by {b.override_name}: {b.reason}</Badge></div>}
                    </li>))}
                </ul>
              </td>
            </tr>))}
        </tbody>
      </Table>

      <Card className="mb-6 max-w-sm">
        {sale.discount_centavos>0&&<><Stat label="Subtotal">{formatPesos(sale.total_centavos+sale.discount_centavos)}</Stat><Stat label="Discount">−{formatPesos(sale.discount_centavos)}</Stat></>}
        <Stat label="Total" strong>{formatPesos(sale.total_centavos)}</Stat>
        <Stat label="Cash">{formatPesos(sale.cash_received_centavos)}</Stat>
        <Stat label="Change">{formatPesos(sale.change_centavos)}</Stat>
      </Card>

      {user.role === "owner" && !sale.voided_at && (<ConfirmDialog action={voidSaleAction} hidden={{ id: sale.id }} triggerLabel="Void sale" title={`Void sale #${sale.id}?`} confirmLabel="Void this sale" message={`This sale of ${formatPesos(sale.total_centavos)} by ${sale.cashier} on ${fmt(sale.sold_at)} will be marked void and its items put back into stock. It stays in the sales history.`}>
          <Field id="reason" label="Why is it being voided?">
            <Input name="reason" required autoComplete="off"/>
          </Field>
        </ConfirmDialog>)}
    </div>);
}
