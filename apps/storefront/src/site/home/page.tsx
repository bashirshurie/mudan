import type {Metadata} from "next";
import {StoreLoading} from '@/components/ui/store-loading';
import {Suspense} from "react";
import {HeroSection} from "@/site/home/hero-section";
import {metadataFor} from '@/platform/seo/pages';
import {StructuredData} from '@/platform/seo/structured-data';

export function generateMetadata(): Promise<Metadata> {
    return metadataFor('');
}

export default function Home({searchParams}: PageProps<'/[locale]'>) {
    return <Suspense fallback={<StoreLoading layout="home"/>}>
        <StructuredData route=""/>
        <HeroSection searchParams={searchParams}/>
    </Suspense>;
}
