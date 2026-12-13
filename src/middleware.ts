import { NextResponse, type NextRequest } from "next/server";

// Fast gate only: pages without a session cookie go to /login.
// The session itself is fully verified against the database on every page and action (requireUser).
const PUBLIC_PATHS = ["/login", "/setup"];

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (PUBLIC_PATHS.includes(path)) return NextResponse.next();
  if (!request.cookies.get("cfw_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ttf|woff2?)$).*)"],
};
