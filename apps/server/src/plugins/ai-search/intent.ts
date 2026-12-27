import { z } from 'zod';

// Only explicitly mapped historical titles become aliases. Stable slugs carry the original lookup words.
const formerTitles = new Map(Object.entries({
    "hodan crepe abaya": "hodan",
    "cabaayadda hodan ee kareebka ah": "hodan",
    "imaan tailored jacket": "imaan",
    "jaakadda imaan ee si gaar ah loo tolay": "imaan",
    "ruun chiffon garbasaar": "ruun",
    "garbasaarka ruun ee shiifoonka ah": "ruun",
    "layla embroidered abaya": "layla",
    "cabaayadda layla ee daabacan": "layla",
    "ayan modal garbasaar": "ayan",
    "garbasaarka ayan ee moodaalka ah": "ayan",
    "idil wrap abaya": "idil",
    "cabaayadda idil ee la isku duubo": "idil",
    "sagal suede jacket": "sagal",
    "jaakadda sagal ee u eg haragga jilicsan": "sagal",
    "safa chiffon garbasaar": "safa",
    "garbasaarka safa ee shiifoonka ah": "safa",
    "najax longline jacket": "najax",
    "jaakadda dheer ee najax": "najax",
    "nasra satin garbasaar": "nasra",
    "garbasaarka nasra ee saataniga ah": "nasra",
    "amal drape abaya": "amal",
    "cabaayadda amal ee laalaabka leh": "amal",
    "hani trench jacket": "hani",
    "jaakadda gaaban ee hani": "hani"
}));

const category = {
    abayas: 'abaya abayas abayaah abyas abya abyaa abbaya abayaas cabaayad cabaayadda cabaayado cabaayadaha abaayo abaaya cabayad',
    jackets: 'jacket jackets jaket jakets jackt jakcet jacktes jaakad jaakadda jaakado jaakadaha',
    garbasaar: 'garbasaar garbassar garbasaarka garbasaaro garbasar scarf scarves hijab shawl',
};
const color = {
    black: 'black madow madaw blak balck',
    merlot: 'merlot maroon burgundy',
    ivory: 'ivory foolmaroodi',
    espresso: 'espresso',
    mocha: 'mocha',
    navy: 'navy',
    camel: 'camel geel',
    olive: 'olive saytuun',
    almond: 'almond yicib',
    mist: 'mist ceeryaamo',
    rose: 'rose casaan',
    red: 'red guduud',
    blue: 'blue buluug',
    white: 'white caddaan cad',
    green: 'green cagaar',
    yellow: 'yellow jaalle',
    purple: 'purple violet',
    orange: 'orange',
    pink: 'pink',
};
const sizes = ['xs', 's', 'm', 'l', 'xl', 'xxl', 'one-size'] as const;
const categories = Object.keys(category) as (keyof typeof category)[];
const colors = Object.keys(color) as (keyof typeof color)[];
const words = (values: Record<string, string>) =>
    new Map(Object.entries(values).flatMap(([key, list]) => list.split(' ').map((word) => [word, key] as const)));
const garments = words(category),
    shades = words(color);
const targets = [...categories, ...colors];
const line = (max: number) =>
    z
        .string()
        .trim()
        .min(1)
        .max(max)
        .regex(/^[^<>@\u0000-\u001f]+$/u)
        .refine((s) => !/(?:https?:|www\.|\d{6}|AIza|password|api[_ -]?key)/i.test(s));
const content = z.strictObject({
    welcome: line(150),
    prompts: z.array(line(92)).min(1).max(4),
    faq: z.array(z.strictObject({ question: line(80), answer: line(240) })).max(5),
});
export const settings = z
    .strictObject({
        revision: z.int().nonnegative(),
        assistant: z.boolean(),
        search: z.boolean(),
        external: z.boolean(),
        minute: z.int().min(0).max(5),
        day: z.int().min(0).max(40),
        en: content,
        so: content,
        synonyms: z
            .array(z.strictObject({ alias: z.string().regex(/^[a-z]{3,22}$/), target: z.enum(targets) }))
            .max(16),
    })
    .refine(
        (s) =>
            new Set(s.synonyms.map((v) => v.alias)).size === s.synonyms.length &&
            s.synonyms.every(
                (v) =>
                    !garments.has(v.alias) &&
                    !shades.has(v.alias) &&
                    !policy(v.alias) &&
                    !skip.has(v.alias) &&
                    !cues.has(v.alias) &&
                    !/^(xxl|stock|available|under|over|budget|price|exact|below|above|usd)$/.test(v.alias),
            ) &&
            [s.en, s.so].every((l) =>
                l.faq.every(
                    (f) =>
                        !policy(f.question + ' ' + f.answer) &&
                        !/\b(stock|available|heli|qiim|price|coupon|discount|dollar)\w*|\$/i.test(
                            f.question + ' ' + f.answer,
                        ),
                ),
            ),
    );
export type Settings = z.infer<typeof settings>;
export const defaults: Settings = {
    revision: 0,
    assistant: true,
    search: true,
    external: false,
    minute: 5,
    day: 40,
    synonyms: [],
    en: {
        welcome: 'What would you like to find? I can check sizes, compare prices or suggest a matching piece.',
        prompts: ['Black abaya under $70 in size M', 'Compare two available jackets', 'Do you offer pickup?'],
        faq: [{ question: 'What is MUDAN?', answer: 'MUDAN is a modest fashion store offering abayas, jackets and garbasaar in English and Somali. Orders here are simulated.' }],
    },
    so: {
        welcome:
            'Maxaad raadinaysaa? Waxaan kaa caawin karaa cabbirrada, isbarbardhigga qiimaha ama dhar isku habboon.',
        prompts: [
            'Cabaayad madow, cabbir M, oo ka yar $70',
            'Isbarbar dhig laba jaakadood',
            'Alaabta ma ka soo qaadan karaa dukaanka?',
        ],
        faq: [
            {
                question: 'Waa maxay MUDAN?',
                answer: 'MUDAN waa dukaan dharka asturan oo iibiya cabaayado, jaakado iyo garbasaar. Dalabyadu waa tijaabo.',
            },
        ],
    },
};
export function normalize(s: string) {
    return s
        .normalize('NFKC')
        .toLowerCase()
        .trim()
        .replace(/\.+$/, '')
        .replace(/[?,!]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}
export function policy(s: string) {
    const text = normalize(s);
    if (/\b(return\w*|refund\w*|exchange\w*|celin\w*|soo celi\w*)\b/.test(text)) return 'returns';
    if (/\b(pickup|pick up|collection point|soo qaad\w*|dukaanka)\b/.test(text)) return 'pickup';
    if (/\b(deliver\w*|shipping|ship|geyn\w*|gaarsiin\w*|keentaan|keenaysaan|keenis\w*|keenid\w*)\b/.test(text)) return 'delivery';
    if (/\b(pay\w*|cash|mobile money|lacag\w*|bixin\w*|card|kaart\w*)\b/.test(text)) return 'payment';
    if (/\b(policy|coupon\w*|promo\w*|discount\w*|dhiimis\w*|guarantee\w*|warranty)\b/.test(text)) return 'other';
}
const money = z.int().min(0).max(999999);
const bound = z.strictObject({ value: money, inclusive: z.boolean() });
export const constraint = z.strictObject({
    category: z.enum(categories).optional(),
    color: z.enum(colors).optional(),
    size: z.enum(sizes).optional(),
    min: bound.optional(),
    max: bound.optional(),
    available: z.literal(true).optional(),
    sort: z.enum(['price-asc', 'price-desc', 'newest']).optional(),
    term: z
        .string()
        .regex(/^[a-z -]{2,48}$/)
        .optional(),
});
export type Filters = z.infer<typeof constraint>;
export const request = z.strictObject({
    text: z.string().trim().min(1).max(240),
    kind: z.enum(['chat', 'search']),
    external: z.boolean(),
    previous: constraint.optional(),
});
const skip = new Set(
    (
        'i me im a an for would like want need show find looking please the to in on of at it with instead make my only how much is are there do you have this that what which any can these ' +
        'size sizes colours colors color colour price prices cost option options and or does two compare match matching matches outfit recommend suggest something ' +
        'waxaan waxaanan rabaa ii raadi tus muuji leh cabbir cabirka cabbirka cabbirrada oo ah ku ma mid ka midab midabada midabbada waa maxay qiimaha immisa igu habboon habboonaan la dhar laba isbarbar dhig heli karaa iga'
    ).split(' '),
);
const cues = new Map([
    ['affordable', 'value'],
    ['cheapest', 'value'],
    ['cheap', 'value'],
    ['jaban', 'value'],
    ['premium', 'premium'],
    ['expensive', 'premium'],
    ['newest', 'recent'],
    ['latest', 'recent'],
    ['cusub', 'recent'],
]);
export type Cue = 'value' | 'premium' | 'recent' | 'compare' | 'match' | 'browse';
export const searchHints = [
    'good value',
    'treat myself',
    'fresh arrivals',
    'qiimo fiican',
    'wax cusub',
    'is qurxin',
] as const;
export const hints = [
    ...searchHints,
    'side by side',
    'price difference',
    'farqiga qiimaha',
    'dhinac dhinac',
    'weigh my options',
    'iga caawi doorashada',
] as const;
export type Intent = {
    filters: Filters;
    cue: Cue;
    hint?: (typeof hints)[number];
    safe: boolean;
    ambiguous: boolean;
    detail: 'size' | 'color' | undefined;
    unknown: string[];
};
export function interpret(raw: string, previous: Filters = {}, synonyms: Settings['synonyms'] = []): Intent {
    const normalized = normalize(raw);
    const text = (formerTitles.get(normalized) ?? normalized)
        .replace(/\b(ruun|ruuun|ruunn)\b/g, 'ruun')
        .replace(/\bshiifon\b/g, 'shiifoon')
        .replace(
            /\bbetween\s+\$?(\d{1,4}(?:\.\d{1,2})?)\s+and\s+\$?(\d{1,4}(?:\.\d{1,2})?)\b/g,
            'at least $1 up to $2',
        )
        .replace(/\b(price low to high|lowest price|low to high)\b/g, 'cheapest')
        .replace(/\b(price high to low|highest price|high to low)\b/g, 'premium')
        .replace(/\bcasaan ubaxeed\b/g, 'rose')
        .replace(/\bhal cabbir\b/g, 'one-size')
        .replace(/\bunder (?:my |the )?budget\b/g, '')
        .replace(/\b(casaan madow|casaanka madow)\b/g, 'merlot')
        .replace(/\bbunni madow\b/g, 'espresso')
        .replace(/\bbunni qaxwo\b/g, 'mocha')
        .replace(/\bcaddaan kareem ah\b/g, 'ivory')
        .replace(/\bcagaar saytuun\b/g, 'olive')
        .replace(/\bmidabka geela\b/g, 'camel')
        .replace(/\bcawl khafiif ah\b/g, 'mist')
        .replace(/\bjaakadood\b/g, 'jaakado')
        .replace(/\bone size\b/g, 'one-size')
        .replace(/\b(buluug madow|dark blue)\b/g, 'navy')
        .replace(/\bin stock\b/g, 'available')
        .replace(/\b(available now|la heli karo|la heli karaa|diyaar ah)\b/g, 'available');
    // Use only complete phrases from our own vocabulary, never a substring of a name.
    const hint = hints.find((s) => (' ' + text + ' ').includes(' ' + s + ' '));
    const matching = /\b(match|matching|matches|habboon|outfit)\b/.test(text);
    let cue: Cue = matching ? 'match' : /\b(compare|isbarbar)\b/.test(text) ? 'compare' : 'browse';
    const f: Filters = {};
    let ambiguous = false;
    const unknown: string[] = [];
    const detail = /\b(colors|colours|midabbada|midabada)\b/.test(text)
        ? 'color'
        : /\b(sizes|cabbirrada)\b/.test(text)
          ? 'size'
          : undefined;
    const remainder = text.replace(
        /(?:\b(under|below|less than|ka yar|over|above|more than|ka badan|up to|at most|no more than|ugu badnaan|budget(?: of)?|maximum|max|at least|minimum|min|ugu yaraan|exactly|exact|usd)\s*|(<=|>=|<|>)\s*)?\$?\s*(\d{1,4})(?:\.(\d{1,2}))?(?![\d.])(?:\s*usd)?/g,
        (_, prefix, op, whole, decimal) => {
            const p = prefix || op || 'exact';
            const value = Number(whole) * 100 + Number((decimal || '').padEnd(2, '0'));
            const lower = [
                'over',
                'above',
                'more than',
                'ka badan',
                'at least',
                'min',
                'minimum',
                'ugu yaraan',
                '>',
                '>=',
            ].includes(p);
            const inclusive = ![
                'under',
                'below',
                'less than',
                'ka yar',
                'over',
                'above',
                'more than',
                'ka badan',
                '<',
                '>',
            ].includes(p);
            const exact = ['exact', 'exactly', 'usd'].includes(p);
            if (((lower || exact) && f.min) || ((!lower || exact) && f.max)) ambiguous = true;
            if (lower || exact) f.min = { value, inclusive };
            if (!lower || exact) f.max = { value, inclusive };
            return ' ';
        },
    );
    const tokens = hint ? (' ' + remainder + ' ').replace(' ' + hint + ' ', ' ') : remainder;
    for (const word of tokens.split(/\s+/).filter(Boolean)) {
        const alias = synonyms.find((x) => x.alias === word)?.target;
        const item = garments.get(word) ?? (alias && alias in category ? alias : undefined);
        const shade = shades.get(word) ?? (alias && alias in color ? alias : undefined);
        if (item) {
            if (f.category && f.category !== item) {
                if (!matching) ambiguous = true;
                continue;
            }
            f.category = item as Filters['category'];
        } else if (shade) {
            if (f.color && f.color !== shade) ambiguous = true;
            f.color = shade as Filters['color'];
        } else if ((sizes as readonly string[]).includes(word)) {
            if (f.size && f.size !== word) ambiguous = true;
            f.size = word as Filters['size'];
        } else if (word === 'available') f.available = true;
        else if (cues.has(word)) {
            cue = cues.get(word) as Cue;
            f.sort = cue === 'value' ? 'price-asc' : cue === 'premium' ? 'price-desc' : 'newest';
        } else if (!skip.has(word)) unknown.push(word);
    }
    // Unknown words can narrow a local product name, never become provider input.
    if (unknown.length) {
        const name = unknown.join(' ');
        if (!/^[a-z -]{2,48}$/.test(name)) ambiguous = true;
        else f.term = name;
    }
    const changed = f.category && previous.category && f.category !== previous.category;
    const filters = { ...previous, ...f };
    if (changed && !f.term) delete filters.term;
    if ((matching || changed) && f.category === 'garbasaar' && !f.size) delete filters.size;
    if (changed && previous.category === 'garbasaar' && !f.size) delete filters.size;
    if (matching && !f.category && previous.category) {
        filters.category = previous.category === 'garbasaar' ? 'abayas' : 'garbasaar';
        delete filters.term;
        delete filters.size;
    }
    if (f.max && !f.min && previous.min && previous.min.value === previous.max?.value) delete filters.min;
    const safe =
        !ambiguous &&
        !unknown.length &&
        !filters.term &&
        !!Object.keys(f).length &&
        !/[^\w\s$?,!.<>-]/.test(raw) &&
        !/\d{5}|[_.-]{2}|\b(?:id|order|phone|token|key|secret|ignore|code)\b/i.test(raw);
    return { filters, cue, hint, safe, ambiguous, detail, unknown };
}

export function pieces(f: Filters, so: boolean) {
    const parts: { key: string; query: string; label: string }[] = [];
    if (f.term) parts.push({ key: 'term', query: f.term, label: f.term });
    if (f.category)
        parts.push({
            key: 'category',
            query: f.category,
            label: so
                ? { abayas: 'Cabaayado', jackets: 'Jaakado', garbasaar: 'Garbasaar' }[f.category]
                : f.category,
        });
    if (f.color)
        parts.push({
            key: 'color',
            query: f.color,
            label: so
                ? ((
                      {
                          black: 'Madow',
                          camel: 'Midabka geela',
                          olive: 'Cagaar saytuun',
                          merlot: 'Casaan madow',
                          rose: 'Casaan ubaxeed',
                          mocha: 'Bunni qaxwo',
                          espresso: 'Bunni madow',
                          navy: 'Buluug madow',
                          ivory: 'Caddaan kareem ah',
                          white: 'Caddaan',
                          blue: 'Buluug',
                          green: 'Cagaar',
                          yellow: 'Jaalle',
                          red: 'Guduud',
                          almond: 'Yicib',
                          mist: 'Cawl khafiif ah',
                      } as Record<string, string>
                  )[f.color] ?? f.color)
                : f.color,
        });
    if (f.size)
        parts.push({ key: 'size', query: f.size, label: (so ? 'Cabbir ' : 'Size ') + f.size.toUpperCase() });
    for (const key of ['min', 'max'] as const) {
        const b = f[key];
        if (!b) continue;
        const price = '$' + (b.value / 100).toFixed(2);
        const op = key === 'min' ? (b.inclusive ? 'at least' : 'over') : b.inclusive ? 'up to' : 'under';
        parts.push({
            key,
            query: op + ' ' + price,
            label: (key === 'min' ? (b.inclusive ? '≥' : '>') : b.inclusive ? '≤' : '<') + ' ' + price,
        });
    }
    if (f.available)
        parts.push({ key: 'available', query: 'available', label: so ? 'Waa la heli karaa' : 'In stock' });
    if (f.sort)
        parts.push({
            key: 'sort',
            query: f.sort === 'newest' ? 'newest' : f.sort === 'price-asc' ? 'cheapest' : 'premium',
            label:
                f.sort === 'newest'
                    ? so
                        ? 'Ugu cusub'
                        : 'Newest'
                    : (so ? 'Qiime' : 'Price') + (f.sort === 'price-asc' ? ' ↑' : ' ↓'),
        });
    return parts;
}

export function messageLanguage(text: string, fallback: string) {
    const words = normalize(text).split(/\s+/);
    const so = /^(waa|maxay|maxaa|ma|igu|rabaa|waxaan|muuji|ii|ka|yar|cabbir\w*|qiim\w*|immisa|isbarbar|dhig|laba|jaakad\w*|cabaay\w*|madow|madaw|muqdisho|keentaan|gaarsiin\w*|helloow|soo|celin\w*|lacag\w*|midab\w*|heli|karaa|dukaanka|jaban|cusub|dheer|ah|oo)$/;
    const en = /^(what|is|are|can|do|you|your|the|me|show|i|want|under|over|compare|two|jacket\w*|abaya\w*|black|size\w*|color\w*|colour\w*|price\w*|stock|cash|deliver\w*|mogadishu|shipping|return\w*|pickup|payment\w*|available|scarf|cheapest|newest|about|tell|please)$/;
    const score = words.reduce((n, word) => n + Number(so.test(word)) - Number(en.test(word)), 0);
    return score > 0 ? 'so' : score < 0 ? 'en' : fallback;
}
export function faqKey(text: string) {
    return normalize(text)
        .replace(/^(?:tell me about|what['’]s|what is|who is|who are|waa maxay|waa maxeey|maxay tahay|waa kuma) (?:the )?mudan(?: store)?$/, 'mudan')
        .replace(/^mudan waa maxay$/, 'mudan');
}
