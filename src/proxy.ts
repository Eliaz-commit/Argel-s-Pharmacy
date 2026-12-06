import { NextResponse, type NextRequest } from "next/server";
// Shortcut only: sends visitors without a session cookie to the sign-in page. The real checks
// (requireUser / requireOwner) run in every page, action and route (research decision 14).
export function proxy(request: NextRequest) {
    if (request.cookies.has("titopos_session"))
        return NextResponse.next();
    const url = new URL("/signin", request.url);
    const { pathname, search } = request.nextUrl;
    if (pathname !== "/")
        url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
}
export const config = {
    matcher: ["/((?!signin|setup|sw\\.js|_next/|favicon\\.ico).*)"],
};
