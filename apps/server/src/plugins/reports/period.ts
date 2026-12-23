import { UserInputError } from '@vendure/core';
import { z } from 'zod';

const day = 86_400_000;
const calendar = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Mogadishu', year: 'numeric', month: '2-digit', day: '2-digit',
});

export interface PeriodInput {
    days?: number;
    start?: string;
    end?: string;
}

// Mogadishu has observed UTC+03 year-round throughout the supported commerce dates.
export function period(input: PeriodInput, now: Date) {
    const today = calendar.format(now);
    const midnight = (date: string) => Date.parse(date + 'T00:00:00+03:00');
    const custom = input.start != null || input.end != null;
    const days = input.days ?? 30;
    if (custom ? (input.days != null || !z.iso.date().safeParse(input.start).success ||
        !z.iso.date().safeParse(input.end).success) : ![1, 7, 30, 90].includes(days)) {
        throw new UserInputError('Choose a preset or two calendar dates.');
    }
    const end = input.end ?? today;
    const start = input.start ?? calendar.format(midnight(today) - (days - 1) * day);
    const from = midnight(start);
    const next = midnight(end) + day;
    const length = next - from;
    if (start < '1970-01-01' || end > today || length <= 0 || length > 366 * day) {
        throw new UserInputError('Choose 1–366 days from 1970 through today.');
    }
    const until = Math.min(next, now.getTime());
    return {
        start, end, previousStart: calendar.format(from - length), previousEnd: calendar.format(from - day),
        partial: end === today,
        bounds: [from, until, from - length, until - length].map(ms => new Date(ms).toISOString()),
    };
}

export function bounded(value: number, min: number, max: number) {
    if (!Number.isInteger(value) || value < min || value > max) throw new UserInputError('Invalid report setting.');
    return value;
}

// The installed DefaultMoneyStrategy stores two decimal places for every currency.
export function threshold(amount: string | undefined, currency: string) {
    const value = amount ?? (currency === 'USD' ? '150' : '');
    if (!/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(value)) {
        throw new UserInputError('Enter a non-negative amount with up to two decimals.');
    }
    const [whole, fraction = ''] = value.split('.');
    return whole + fraction.padEnd(2, '0');
}
