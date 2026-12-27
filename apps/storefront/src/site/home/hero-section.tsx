import {HeroPicture} from './hero-picture';
import {Link} from '@/platform/i18n/navigation';
import {getRouteLocale} from '@/platform/i18n/server';
import {query} from '@/platform/vendure/api';
import {graphql, type ResultOf} from '@/platform/vendure/graphql';
import {FeaturedProducts} from '@/features/products/featured-products';
import {loadCards} from '@/features/products/card-data';
import {groupKey} from '@/features/products/options';
import {Retry} from '@/components/ui/mudan';
import {Look} from './look';

const Homepage = graphql(`
    query Homepage {
        mudanHomepage {
            banner {
                desktop { source }
                mobile { source }
                eyebrow title tagline alt actionLabel target
            }
            featuredHeading
            featured { id }
            lookLabel lookDescription
            look { color product { id } }
        }
    }
`);

async function Outfit({home}: {home: NonNullable<ResultOf<typeof Homepage>['mudanHomepage']>}) {
    const products = await loadCards(home.look.map(i => i.product.id)).catch(() => []);
    const items = home.look.flatMap(({color, product}) => {
        const item = products.find(p => p.id === product.id);
        // The editor stores the selected option label. Resolve it once to a stable option ID and code.
        const option = item?.optionGroups.find(g => groupKey(g.code) === 'color')?.options.find(o => o.name === color || o.code === color.toLowerCase());
        if (!item || !option) return [];
        const variants = item.variants.filter(v => v.options.some(o => o.id === option.id));
        return variants.length ? [{product: {...item, variants}, color: option.name, code: option.code}] : [];
    });
    return items.length ? <Look title={home.lookLabel} subtitle={home.banner?.title}
        image={home.banner?.mobile.source} description={home.lookDescription} items={items}/> : null;
}

export async function HeroSection({searchParams}: Pick<PageProps<'/[locale]'>, 'searchParams'>) {
    const locale = await getRouteLocale();
    const result = await query(Homepage, undefined, {
        languageCode: locale, fetch: {cache: 'no-store'},
    }).catch(() => null);
    if (!result) return <Retry/>;
    const home = result.data.mudanHomepage;
    const banner = home?.banner;
    const look = home?.look.length ? <Outfit home={home}/> : null;
    return <main className="mudan">
        {banner ? <section className="hero">
            <HeroPicture desktop={banner.desktop.source} mobile={banner.mobile.source} alt={banner.alt}/>
            <div className="hero-copy">
                <p className="overline">{banner.eyebrow}</p>
                <h1>{banner.title}</h1>
                <p className="lead">{banner.tagline}</p>
                <div className="hero-actions">
                    <Link className="primary" prefetch={false} href={banner.target}>{banner.actionLabel}</Link>
                    {look}
                </div>
            </div>
        </section> : <div className="wrap no-banner"><h1>MUDAN</h1>{look}</div>}
        {home?.featured.length ? <FeaturedProducts ids={home.featured.map(p => p.id)}
            heading={home.featuredHeading} params={await searchParams}/> :
            <div className="empty"><Link className="primary" prefetch={false} href="/search">{locale === 'so' ? 'Dhammaan dharka' : 'Shop All'}</Link></div>}
    </main>;
}
