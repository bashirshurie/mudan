'use client';

import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {useTranslations} from 'next-intl';
import {useSearchParams} from 'next/navigation';
import {MessageCircle, ArrowUp, RotateCcw, Search} from 'lucide-react';
import {Link, usePathname, useRouter} from '@/platform/i18n/navigation';
import {Panel, Photo} from '@/components/ui/mudan';
import {Price} from '@/features/pricing/price';
import {sessionChannel} from '@/features/products/favorite-session';
import {ask} from './ask';
import type {Guide, Reply} from './shopping-data';
import './assistant.css';

type Turn = {question: string; reply: Reply};

function Status({reason}: {reason: string}) {
    const t = useTranslations('Assistant');
    const code =
        reason === 'live'
            ? 'live'
            : reason === 'local'
              ? 'local'
              : reason === 'error'
                ? 'error'
                : reason === 'disabled'
                  ? 'disabled'
                  : reason === 'private'
                    ? 'private'
                    : ['quota', 'daily', 'minute', 'frequency', 'cooldown', 'busy'].includes(reason)
                      ? 'limit'
                      : 'fallback';
    return <small className="guide-status">{t(code)}</small>;
}

const changeEvent = 'mudan-privacy';
function consent(allow: boolean) {
    try {
        if (allow) sessionStorage.setItem(changeEvent, 'allowed');
        else sessionStorage.removeItem(changeEvent);
    } catch { /* Storage is optional. The default is local only. */ }
    window.dispatchEvent(new Event(changeEvent));
}
function preference() {
    try { return sessionStorage.getItem(changeEvent) === 'allowed'; } catch { return false; }
}
function subscribe(listener: () => void) {
    window.addEventListener(changeEvent, listener);
    return () => window.removeEventListener(changeEvent, listener);
}
function useSharing() {
    return useSyncExternalStore(subscribe, preference, () => false);
}
function Privacy({enabled, share}: {enabled: boolean; share: boolean}) {
    const t = useTranslations('Assistant');
    return enabled ? (
        <details className="guide-consent">
            <summary>{t('privacy')} · {share ? 'Gemini' : t('local')}</summary>
            <p>{t('consent')}</p>
            <button type="button" className="link" onClick={() => consent(!share)}>
                {t(share ? 'revoke' : 'allow')}
            </button>
        </details>
    ) : <Status reason="local" />;
}

function useSessionReset(clear: () => void) {
    const reset = useRef(clear);
    useEffect(() => {
        reset.current = clear;
    });
    useEffect(() => {
        const channel = sessionChannel();
        const end = () => reset.current();
        channel?.addEventListener('message', end);
        window.addEventListener('mudan-session', end);
        window.addEventListener('pageshow', restore);
        function restore(event: PageTransitionEvent) { if (event.persisted) end(); }
        return () => {
            channel?.removeEventListener('message', end);
            window.removeEventListener('mudan-session', end);
            window.removeEventListener('pageshow', restore);
        };
    }, []);
}

// Keep the normal corner position as a stable reference when a purchase action scrolls past.
function useLauncherPosition(path: string, enabled: boolean) {
    const anchor = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const corner = anchor.current;
        if (!corner || !enabled) return;
        const position = () => {
            const box = corner.getBoundingClientRect();
            let lift = 0;
            const actions = document.querySelectorAll('.purchase, .favorite-item .primary, .hero .primary, .guide-searchline button, .bar-tools');
            // Work upwards so clearing one row cannot cover the row above it.
            for (const action of Array.from(actions).reverse()) {
                const rect = action.getBoundingClientRect();
                if (rect.right > box.left && rect.left < box.right && rect.bottom > box.top - lift && rect.top < box.bottom - lift) {
                    lift = box.bottom - rect.top + 10;
                }
            }
            let inset = 0;
            for (const heart of document.querySelectorAll('.wish')) {
                const rect = heart.getBoundingClientRect();
                if (rect.right > box.left - 4 && rect.left < box.right && rect.bottom > box.top - lift - 4 && rect.top < box.bottom - lift + 4) {
                    inset = box.right - rect.left + 10;
                }
            }
            corner.style.setProperty('--lift', lift + 'px');
            corner.style.setProperty('--inset', inset + 'px');
        };
        const observer = new ResizeObserver(position);
        observer.observe(document.body);
        window.addEventListener('scroll', position, {passive: true});
        window.addEventListener('resize', position);
        return () => {
            observer.disconnect();
            window.removeEventListener('scroll', position);
            window.removeEventListener('resize', position);
        };
    }, [path, enabled]);
    return anchor;
}

export function Assistant({guide}: {guide: Guide}) {
    const t = useTranslations('Assistant');
    const path = usePathname();
    const anchor = useLauncherPosition(path, guide.assistant);
    const [open, show] = useState(false);
    const [turns, set] = useState<Turn[]>([]);
    const [value, change] = useState('');
    const share = useSharing();
    const [pending, wait] = useState('');
    const last = useRef<HTMLDivElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const generation = useRef(0);
    function reset() {
        ++generation.current;
        set([]);
        wait('');
        change('');
        consent(false);
        input.current?.focus();
    }
    useSessionReset(() => {
        reset();
        show(false);
    });
    useEffect(() => {
        if (open) {
            input.current?.focus({preventScroll: true});
            last.current?.scrollIntoView({block: 'start'});
        }
    }, [open, turns, pending]);
    if (!guide.assistant || !/^\/(?:$|search|collection\/|product\/|campaigns\/|favorites)/.test(path))
        return null;
    async function send(raw: string) {
        const question = raw.trim();
        if (!question || pending) return;
        const ticket = ++generation.current;
        wait(question);
        change('');
        const previous = [...turns].reverse().find((turn) => turn.reply.previous)?.reply.previous;
        const reply = await ask('chat', question, guide.external && share && preference(), previous);
        if (generation.current !== ticket) return;
        set((list) => [...list.slice(-5), {question, reply}]);
        wait('');
    }
    return (
        <div className="mudan guide-launch" ref={anchor}>
            <button type="button" className="guide-open" aria-label={t('open')} aria-haspopup="dialog"
                aria-expanded={open} onClick={event => {
                    // Panel restores the previously focused element, including on touch browsers.
                    event.currentTarget.focus({preventScroll: true});
                    show(true);
                }}>
                <MessageCircle aria-hidden="true" />
                <span aria-hidden="true">{t('open')}</span>
            </button>
            {open && (
                <Panel close={() => show(false)} title={t('title')}>
                    <div className="guide-top">
                        <Privacy enabled={guide.external} share={share} />
                        <button className="guide-reset" onClick={reset}>
                            <RotateCcw size={15} />
                            {t('reset')}
                        </button>
                    </div>
                    <div className="guide-log" role="log" aria-label={t('title')} aria-live="polite">
                        <div className="guide-welcome">
                            <span>MUDAN</span>
                            <p>{guide.welcome}</p>
                        </div>
                        {!turns.length && !pending && (
                            <div className="guide-ideas">
                                {guide.prompts.map((prompt, i) => (
                                    <button key={i} onClick={() => send(prompt)}>
                                        {prompt}
                                    </button>
                                ))}
                            </div>
                        )}
                        {turns.map(({question, reply}, i) => (
                            <div key={i} ref={!pending && i === turns.length - 1 ? last : undefined}>
                                <p className="guide-question">{question}</p>
                                {reply.answer && <p>{reply.answer}</p>}
                                {reply.parts?.length ? (
                                    <p className="guide-details">{reply.parts.map((x) => x.label).join(' · ')}</p>
                                ) : null}
                                {reply.cards?.map((card) => (
                                    <Link
                                        key={card.href}
                                        href={card.href}
                                        prefetch={false}
                                        onClick={() => show(false)}
                                        className="guide-card"
                                    >
                                        <Photo src={card.image} alt="" />
                                        <span>
                                            <strong>{card.name}</strong>
                                            <span>
                                                {card.color} · {card.size}
                                            </span>
                                            <span>
                                                <Price value={card.price} /> ·{' '}
                                                {t(card.available ? 'stock' : 'out')}
                                            </span>
                                            {card.shown && <small>{t('shown', {color: card.shown})}</small>}
                                        </span>
                                    </Link>
                                ))}
                                {(guide.external || reply.reason !== 'local') && <Status reason={reply.reason} />}
                            </div>
                        ))}
                        {pending && (
                            <div ref={last}>
                                <p className="guide-question">{pending}</p>
                                <p role="status">{t('loading')}</p>
                            </div>
                        )}
                    </div>
                    <form
                        className="guide-form"
                        onSubmit={(e) => {
                            e.preventDefault();
                            send(value);
                        }}
                    >
                        <div>
                            <input
                                aria-label={t('ask')}
                                placeholder={t('ask')}
                                maxLength={240}
                                value={value}
                                ref={input}
                                autoComplete="off"
                                onChange={(e) => change(e.target.value)}
                            />
                            <button disabled={!!pending || !value.trim()} aria-label={t('send')}>
                                <ArrowUp size={21} />
                            </button>
                        </div>
                        <small>{t('notice')}</small>
                    </form>
                </Panel>
            )}
        </div>
    );
}

export function IntelligentSearch({external}: {external: boolean}) {
    const t = useTranslations('Assistant');
    const params = useSearchParams();
    const term = params.get('q') ?? '';
    const [text, change] = useState(term);
    const share = useSharing();
    const [pending, wait] = useState(false);
    const [reply, set] = useState<Reply>();
    const router = useRouter();
    const generation = useRef(0);
    useSessionReset(() => {
        ++generation.current;
        change(term);
        consent(false);
        wait(false);
        set(undefined);
    });
    useEffect(() => {
        ++generation.current;
        wait(false);
        change(term);
    }, [term]);
    async function submit() {
        const raw = text.trim();
        if (pending) return;
        if (/@|https?:|www\.|\d(?:[\s()+-]*\d){6,}|\b(password|token|secret|api[_ -]?key|order number)\b/i.test(raw)) {
            set({reason: 'private'});
            return;
        }
        const ticket = ++generation.current;
        wait(true);
        set(undefined);
        const constrained = ['sort','facets','category','color','size','price'].some(key => params.has(key));
        const answer: Reply = raw && external && share && preference() && !constrained
            ? await ask('search', raw, true) : {reason: 'local'};
        if (ticket !== generation.current) return;
        wait(false);
        set(answer);
        const url = new URLSearchParams(params);
        if (raw) url.set('q', raw);
        else url.delete('q');
        // Keep exactly what the shopper typed, including when Gemini supplied a sort.
        if (answer.reason === 'live') {
            const sort = answer.parts?.find(p => p.key === 'sort')?.query;
            if (sort) url.set('sort', sort === 'cheapest' ? 'price-asc' : sort === 'premium' ? 'price-desc' : 'newest');
        }
        url.delete('page');
        router.push('/search' + (url.size ? '?' + url : ''), {scroll: false});
    }
    return (
        <form
            className="guide-search"
            onSubmit={(e) => {
                e.preventDefault();
                submit();
            }}
        >
            <div className="guide-searchline">
                <Search size={18} />
                <input
                    type="search"
                    autoComplete="off"
                    list="guide-suggestions"
                    maxLength={240}
                    placeholder={t('example')}
                    aria-label={t('smart')}
                    value={text}
                    onChange={(e) => change(e.target.value)}
                />
                <datalist id="guide-suggestions">
                    <option value={t('example')} />
                    <option value={t('another')} />
                </datalist>
                <button disabled={pending || (!text.trim() && !term)}>{pending ? t('loading') : t('smart')}</button>
            </div>
            <div role="status">
                {external && <Privacy enabled share={share} />}
                {reply ? (
                    <>
                        <Status reason={reply.reason} /> {reply.answer}
                    </>
                ) : (
                    !external && <Status reason="local" />
                )}
            </div>
        </form>
    );
}
