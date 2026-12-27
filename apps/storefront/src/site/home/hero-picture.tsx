'use client';

import Image from 'next/image';
import {useState} from 'react';

export function HeroPicture({desktop, mobile, alt}: {desktop: string; mobile: string; alt: string}) {
    const [failed, setFailed] = useState<string[]>([]);
    const fallback = failed.includes(desktop) ? mobile : desktop;
    if (failed.includes(fallback)) return null;
    return <picture>
        {!failed.includes(mobile) && <source media="(max-width: 640px)" width={1080} height={1350} srcSet={mobile} sizes="100vw"/>}
        <Image key={failed.length} unoptimized fetchPriority="high" loading="eager" src={fallback}
            sizes="100vw" alt={alt} width={2172} height={724} onError={e => {
                const url = e.currentTarget.currentSrc || e.currentTarget.src;
                setFailed(previous => [...previous, url]);
            }}/>
    </picture>;
}
