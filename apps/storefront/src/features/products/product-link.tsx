'use client';

import type {ReactNode} from 'react';
import {Link} from '@/platform/i18n/navigation';
import {rememberListing} from './favorite-session';

export function ProductLink({href, children}: {href: string; children: ReactNode}) {
    return <Link className="product" prefetch={false} scroll={false} onClick={rememberListing} href={href}>
        {children}
    </Link>;
}
