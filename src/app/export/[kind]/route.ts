import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { expiryCsv, salesCsv, stockCsv } from "@/lib/reports";
import { getCurrentUser } from "@/lib/session";
import { isDay, todayPh } from "@/lib/time";
import { can,canReport } from '@/lib/permissions';
const plain = (text: string, status: number) => new NextResponse(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
/** CSV downloads for Excel (contracts/csv-exports.md). Owner only; changes nothing. */
export async function GET(request: NextRequest, { params }: {
    params: Promise<{
        kind: string;
    }>;
}) {
    const user = await getCurrentUser();
    if (!user)
        return NextResponse.redirect(new URL("/signin", request.url));
    const db = getDb();
    const today = todayPh();
    const sp = request.nextUrl.searchParams;
    const from = isDay(sp.get("from")) ? sp.get("from")! : today;
    const to = isDay(sp.get("to")) ? sp.get("to")! : from;
    const kind=(await params).kind;
    if(kind==='sales.csv' ? !canReport(user,from,to,today)||!can(user,'report_turnover') : user.role!=='owner')return plain('You do not have permission to download this report.',403);
    let body: string, name: string;
    switch (kind) {
        case "sales.csv":
            [body, name] = [(await salesCsv(db, user, from, to)), `sales_${from}_${to}.csv`];
            break;
        case "stock.csv":
            [body, name] = [(await stockCsv(db, user)), `stock_${today}.csv`];
            break;
        case "expiry.csv":
            [body, name] = [(await expiryCsv(db, user)), `expiry_${today}.csv`];
            break;
        default: return plain("That export does not exist.", 404);
    }
    return new NextResponse(body, {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, 'Cache-Control':'private, no-store' },
    });
}
