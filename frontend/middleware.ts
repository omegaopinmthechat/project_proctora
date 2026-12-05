import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "proctora_session";

/**
 * O11 server-side route guard:
 * Checks only presence of the HttpOnly `proctora_session` flag cookie.
 * Real authentication & authorization always happen in the backend API.
 */
export function middleware(req: NextRequest) {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";
  let isSameHost = false;
  try {
    isSameHost = new URL(apiUrl).hostname === req.nextUrl.hostname;
  } catch {
    isSameHost = false;
  }

  // Cross-origin API (e.g. proctorain.vercel.app -> project-proctora.vercel.app):
  // `proctora_session` is stored on the API origin, so Next.js middleware on the
  // frontend cannot read it. Client-side `RequireAuth` / `DashboardPage` handle auth.
  if (!isSameHost) {
    return NextResponse.next();
  }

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
  matcher: [
    "/dashboard/:path*",
    "/quizzes/:path*",
    "/q/:path*",
    "/attempts/:path*",
    "/exam/:path*",
  ],
};
