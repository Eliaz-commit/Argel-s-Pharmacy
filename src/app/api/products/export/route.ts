import { type NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { getDb } from '@/lib/db';
import { exportProducts } from '@/lib/product-transfer';
import { todayPh } from '@/lib/time';
import { can } from '@/lib/permissions';
export async function GET(request: NextRequest) {
    const user = await getCurrentUser();
    if (!user)
        return new NextResponse('Sign in to export products.', { status: 401 });
    if (!can(user, 'products_write'))
        return new NextResponse('You do not have permission to export products.', { status: 403 });
    const format = request.nextUrl.searchParams.get('format');
    if (format !== 'xlsx' && format !== 'csv')
        return new NextResponse('Choose xlsx or csv.', { status: 400 });
    const bytes = await exportProducts(getDb(), format, can(user, 'purchase_full'));
    return new NextResponse(new Uint8Array(bytes), { headers: {
            'Content-Type': format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="products_${todayPh()}.${format}"`,
            'Cache-Control': 'no-store',
        } });
}
