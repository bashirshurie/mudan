import createMiddleware from 'next-intl/middleware';
import {NextRequest, NextResponse} from 'next/server';
import {routing} from './platform/i18n/routing';

const middleware = createMiddleware(routing);

export function proxy(request: NextRequest) {
    if (request.nextUrl.pathname.startsWith('/assets/')) return NextResponse.next();
    if (/^\/de(?:\/|$)/.test(request.nextUrl.pathname)) {
        const url = request.nextUrl.clone();
        url.pathname = url.pathname.replace(/^\/de/, '/en');
        return NextResponse.redirect(url);
    }
    return middleware(request);
}

export const config = {matcher: ['/((?!api|_next|_vercel|.*\\..*).*)']};
