export function deliveryFee(discountedMerchandise: number, rate = 400, threshold = 7500) {
    return discountedMerchandise >= threshold ? 0 : rate;
}
