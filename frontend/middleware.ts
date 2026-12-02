import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "proctora_session";

/**
 * O11 server-side route guard:
 * Checks only presence of the HttpOnly `proctora_session` flag cookie.
 * Real authentication & authorization always happen in the backend API.
 */
export function middleware(req: NextRequest) {
  const hasSession = req.cookies.has(SESSION_COOKIE);
  if (!hasSession) {
    const loginUrl = new URL("/auth", req.url);
    loginUrl.searchParams.set("tab", "login");
    loginUrl.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/quizzes/:path*", "/q/:path*", "/attempts/:path*"],
};
