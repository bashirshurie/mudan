export type InventorySettings = {trackInventory: boolean; outOfStockThreshold: number};
export type StockVariant = {
    id: string; sku: string; stockOnHand: number; stockAllocated: number;
    trackInventory: 'TRUE' | 'FALSE' | 'INHERIT';
    useGlobalOutOfStockThreshold: boolean; outOfStockThreshold: number;
};

// Mirror ProductVariantService.getSaleableStockLevel. Never change Vendure's selling rules.
export function saleable(variant: StockVariant, settings: InventorySettings): number | null {
    const tracked = variant.trackInventory === 'INHERIT' ? settings.trackInventory : variant.trackInventory === 'TRUE';
    if (!tracked) return null;
    const reserve = variant.useGlobalOutOfStockThreshold ? settings.outOfStockThreshold : variant.outOfStockThreshold;
    return Math.max(0, variant.stockOnHand - variant.stockAllocated - reserve);
}
