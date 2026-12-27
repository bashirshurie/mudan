import { getLocale } from 'next-intl/server';
import { getRouteLocale } from '@/platform/i18n/server';
import { Link, redirect } from '@/platform/i18n/navigation';
import { mutate, query } from '@/platform/vendure/api';
import { graphql } from '@/platform/vendure/graphql';
import { setAuthToken } from '@/platform/vendure/auth-token';
import { Photo, Retry } from '@/components/ui/mudan';
import {metadataFor} from '@/platform/seo/pages';
import {StructuredData} from '@/platform/seo/structured-data';
import { Coupon } from './coupon';
import styles from './campaign.module.css';

const read = graphql(`
    query CampaignPage($slug: String!) {
        mudanCampaign(slug: $slug) {
            title
            message
            cta
            preview
            coupon
        }
    }
`);
const choose = graphql(`
    mutation ChooseCampaign($slug: String!) {
        chooseCampaign(slug: $slug)
    }
`);

async function follow(slug: string) {
    'use server';
    const locale = await getLocale();
    const { data, token } = await mutate(choose, { slug }, { useAuthToken: true });
    const target = data.chooseCampaign;
    if (target && /^\/(?:search|(?:product|collection)\/[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(target)) {
        if (token) await setAuthToken(token);
        return redirect({ locale, href: target });
    }
    return redirect({ locale, href: '/search' });
}

export async function generateMetadata({params}: PageProps<'/[locale]/campaigns/[slug]'>) {
    return metadataFor('/campaigns/' + (await params).slug);
}

export default async function CampaignPage({ params }: PageProps<'/[locale]/campaigns/[slug]'>) {
    const { slug } = await params;
    const locale = await getRouteLocale();
    const so = locale === 'so';
    const result = await query(read, { slug }, { languageCode: locale, fetch: { cache: 'no-store' } }).catch(
        () => null,
    );
    if (!result) return <Retry />;
    const page = result.data.mudanCampaign;
    const shop = (
        <Link className="link" prefetch={false} href="/search">
            {so ? 'Dhammaan dharka' : 'Shop all'}
        </Link>
    );
    if (!page)
        return (
            <main className="mudan wrap">
                <div className={styles.empty}>
                    <h1>{so ? 'Ololahan hadda lama heli karo.' : 'This campaign is currently unavailable.'}</h1>
                    {shop}
                </div>
            </main>
        );
    return (
        <main className="mudan wrap">
            <StructuredData route={'/campaigns/' + slug}/>
            <article className={styles.feature}>
                {page.preview && (
                    <Photo src={'http://127.0.0.1:3000/assets/' + page.preview} alt="" className={styles.image} />
                )}
                <div className={styles.copy}>
                    <p className="overline">MUDAN &nbsp; / &nbsp; {so ? 'Xulashada maanta' : 'In focus'}</p>
                    <h1>{page.title}</h1>
                    <p>{page.message}</p>
                    {page.coupon && <Coupon code={page.coupon} so={so} />}
                    <form action={follow.bind(null, slug)}>
                        <button type="submit" className="primary">
                            {page.cta} <span aria-hidden="true"> →</span>
                        </button>
                        {shop}
                    </form>
                </div>
            </article>
        </main>
    );
}
