// Preserve leading zeros. Forty is the existing contact field limit, not a national format.
export function digitsOnly(value: string) {
    return value.length <= 40 && !/[^0-9]/.test(value);
}
