import type { Metadata } from "next";
import { notFound,forbidden } from "next/navigation";
import { getDb, getSetting } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { formatPesos } from "@/lib/money";
import { getSale, saleLines,canViewSale } from "@/lib/sales";
import { requireUser } from "@/lib/session";
import { fmt } from "@/lib/time";
import { PrintControls } from "./PrintControls";
export const metadata: Metadata = { title: "Sales slip" };
/** Print-only slip for 58 mm or 80 mm thermal paper, printed through the browser's print dialog. */
export default async function SlipPage({ params, searchParams }: {
    params: Promise<{
        id: string;
    }>;
    searchParams: Search;
}) {
    const user=await requireUser();
    const db = getDb();
    const sale = (await getSale(db, Number((await params).id)));
    if (!sale)
        notFound();
    if(!canViewSale(user,sale))forbidden();
    const lines = (await saleLines(db, sale.id));
    const width = first((await searchParams).w) === "80" ? 80 : 58;
    const hr = <hr className="my-[2mm] border-0 border-t border-dashed border-black"/>;
    return (<div style={{ width: `${width}mm` }} className="mx-auto bg-white p-[3mm] font-mono text-[12px] leading-[1.35] text-black">
      <style>{"@page { margin: 0; } html, body { background: #fff; }"}</style>
      <h1 className="mb-[2mm] text-center font-mono text-[14px] font-bold text-black">{(await getSetting(db, "store_name", "Pharmacy"))}</h1>
      <p className="text-center">Sales slip #{sale.id}<br />{fmt(sale.sold_at)}<br />Cashier: {sale.cashier}</p>
      {sale.voided_at && <p className="text-center font-bold">*** VOIDED ***</p>}
      {hr}
      <table className="w-full border-collapse">
        <tbody>
          {lines.map((l) => [
            <tr key={`${l.id}n`}><td colSpan={2}>{l.brand_name} {l.strength_form}</td></tr>,
            <tr key={`${l.id}q`}>
              <td className="pl-[1em]">{l.qty} × {formatPesos(l.unit_price_centavos)}</td>
              <td className="text-right whitespace-nowrap">{formatPesos(l.line_total_centavos)}</td>
            </tr>,
        ])}
        </tbody>
      </table>
      {hr}
      <table className="w-full border-collapse">
        <tbody>
          {sale.discount_centavos>0&&<><tr><td>Subtotal</td><td className="text-right">{formatPesos(sale.total_centavos+sale.discount_centavos)}</td></tr><tr><td>Discount</td><td className="text-right">−{formatPesos(sale.discount_centavos)}</td></tr></>}
          <tr className="font-bold"><td>TOTAL</td><td className="text-right">{formatPesos(sale.total_centavos)}</td></tr>
          <tr><td>Cash</td><td className="text-right">{formatPesos(sale.cash_received_centavos)}</td></tr>
          <tr><td>Change</td><td className="text-right">{formatPesos(sale.change_centavos)}</td></tr>
        </tbody>
      </table>
      {hr}
      <p className="text-center">This is not an official receipt.<br />Thank you!</p>
      <PrintControls otherWidth={width === 80 ? 58 : 80}/>
    </div>);
}
