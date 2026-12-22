import {useTranslations} from 'next-intl';
import {Price} from '@/features/pricing/price';

export function PriceRange({variants}: {variants: {priceWithTax: number; currencyCode: string}[]}) {
    const t = useTranslations('Availability');
    if (!variants.length) return <>{t('missing')}</>;
    const amounts = variants.map(v => v.priceWithTax);
    const min = Math.min(...amounts), max = Math.max(...amounts);
    const currencyCode = variants[0].currencyCode;
    return <><Price value={min} currencyCode={currencyCode}/>
        {min !== max && <> – <Price value={max} currencyCode={currencyCode}/></>}
    </>;
}
