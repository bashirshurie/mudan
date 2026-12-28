'use client';

import Image from 'next/image';
import {localAsset} from '@/platform/vendure/asset';
import {useState} from 'react';

export function HeroPicture({desktop, mobile, alt}: {desktop: string; mobile: string; alt: string}) {
    const [failed, setFailed] = useState<string[]>([]);
    const wide = localAsset(desktop);
    const narrow = localAsset(mobile);
    const fallback = failed.includes(wide) ? narrow : wide;
    if (failed.includes(fallback)) return null;
    return <picture>
        {!failed.includes(narrow) && <source media="(max-width: 640px)" width={1080} height={1350} srcSet={narrow} sizes="100vw"/>}
        <Image key={failed.length} unoptimized fetchPriority="high" loading="eager" src={fallback}
            sizes="100vw" alt={alt} width={2172} height={724} onError={e => {
                const url = e.currentTarget.currentSrc || e.currentTarget.src;
                setFailed(previous => [...previous, new URL(url).pathname]);
            }}/>
    </picture>;
}
