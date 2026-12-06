import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { lookupItems } from "@/lib/items";
import { getCurrentUser } from "@/lib/session";
const Query = z.string().max(100);
/** The sell screen's search box: matching active items, exact barcode first. Changes nothing. */
export async function GET(request: NextRequest) {
    if (!(await getCurrentUser()))
        return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const q = Query.safeParse(request.nextUrl.searchParams.get("q") ?? "");
    if (!q.success)
        return NextResponse.json([], { status: 400 });
    return NextResponse.json((await lookupItems(getDb(), q.data)));
}
