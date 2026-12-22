import {ProductCard} from './components/product-card';
import type {CardData} from './card-data';

export function ProductGrid({products, small = false}: {products: CardData[]; small?: boolean}) {
    return <div className={small ? 'smallgrid' : 'grid'}>
        {products.map(product => <ProductCard key={product.id} product={product}/>)}
    </div>;
}
