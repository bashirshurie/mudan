import {getTranslations} from 'next-intl/server';
import {Bag} from '../bag';
import {noIndexRobots} from '@/config/metadata';

export async function generateMetadata() {
    return {title: (await getTranslations('Bag'))('bag'), robots: noIndexRobots()};
}

export default async function CartPage() {
    return <div className="mudan">
        <main className="bag-page wrap catalog">
            <h1>{(await getTranslations('Bag'))('bag')}</h1><Bag/>
        </main>
    </div>;
}
