import type {Metadata} from "next";
import {Suspense} from "react";
import {HeroSection} from "@/site/home/hero-section";
import {metadataFor} from '@/platform/seo/pages';
import {StructuredData} from '@/platform/seo/structured-data';

export function generateMetadata(): Promise<Metadata> {
    return metadataFor('');
}

export default function Home({searchParams}: PageProps<'/[locale]'>) {
    return <Suspense fallback={<p role="status" className="p-8">MUDAN…</p>}>
        <StructuredData route=""/>
        <HeroSection searchParams={searchParams}/>
    </Suspense>;
}
