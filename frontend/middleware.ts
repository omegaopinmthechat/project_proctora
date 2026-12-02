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

  // When frontend and backend run on different hosts (e.g., separate Vercel
  // deployments or localhost + Vercel), HttpOnly backend cookies (`proctora_session`)
  // are scoped to the API origin and invisible to Next.js Edge middleware. Client-side
  // `RequireAuth` / `DashboardPage` handle OAuth `#token=` consumption and `/api/auth/refresh`.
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
  matcher: ["/dashboard/:path*", "/quizzes/:path*", "/q/:path*", "/attempts/:path*"],
};
