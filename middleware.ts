import { NextResponse, type NextRequest } from "next/server";
import {
  isOwnerConsoleAssetPath,
  isOwnerConsoleHost,
  normalizeHost,
  ownerConsoleUrl,
  shouldRedirectApexOwnerPath,
} from "@/lib/owner-host";

export function middleware(request: NextRequest) {
  const host = normalizeHost(request.headers.get("host") || request.nextUrl.hostname);
  const { pathname, search } = request.nextUrl;

  if (shouldRedirectApexOwnerPath(host, pathname)) {
    return NextResponse.redirect(ownerConsoleUrl(pathname, search), 308);
  }

  if (isOwnerConsoleHost(host) && !isOwnerConsoleAssetPath(pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/owner/login";
    login.search = "";
    return NextResponse.redirect(login);
  }

  const response = NextResponse.next();

  // Grade and chapter pages depend on the signed-in plan. Do not let a shared
  // cache store one student's lesson and show it to someone else.
  if (/^\/learn\/[^/]+\/[^/]+/.test(pathname)) {
    response.headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
    response.headers.set("CDN-Cache-Control", "private, no-store");
    response.headers.set("Vercel-CDN-Cache-Control", "private, no-store");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
