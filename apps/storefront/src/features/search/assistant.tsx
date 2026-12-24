'use client';

import {useEffect, useRef, useState} from 'react';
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

function Privacy({enabled, share, set}: {enabled: boolean; share: boolean; set: (value: boolean) => void}) {
    const t = useTranslations('Assistant');
    return enabled ? (
        <label className="guide-consent">
            <input type="checkbox" checked={share} onChange={(e) => set(e.target.checked)} />
            <span>{t('consent')}</span>
        </label>
    ) : (
        <Status reason="local" />
    );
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
        window.addEventListener('pagehide', end);
        return () => {
            channel?.removeEventListener('message', end);
            window.removeEventListener('mudan-session', end);
            window.removeEventListener('pagehide', end);
        };
    }, []);
}

export function Assistant({guide}: {guide: Guide}) {
    const t = useTranslations('Assistant');
    const path = usePathname();
    const [open, show] = useState(false);
    const [turns, set] = useState<Turn[]>([]);
    const [value, change] = useState('');
    const [share, consent] = useState(false);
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
        const reply = await ask('chat', question, share, previous);
        if (generation.current !== ticket) return;
        set((list) => [...list.slice(-5), {question, reply}]);
        wait('');
    }
    return (
        <div className="mudan guide-launch">
            <button className="guide-open" onClick={() => show(true)} aria-haspopup="dialog">
                <MessageCircle size={17} />
                {t('open')}
            </button>
            {open && (
                <Panel close={() => show(false)} title={t('title')}>
                    <div className="guide-top">
                        <Privacy enabled={guide.external} share={share} set={consent} />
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
    const [text, change] = useState('');
    const [share, consent] = useState(false);
    const [pending, wait] = useState(false);
    const [reply, set] = useState<Reply>();
    const params = useSearchParams();
    const router = useRouter();
    const generation = useRef(0);
    useSessionReset(() => {
        ++generation.current;
        change('');
        consent(false);
        wait(false);
        set(undefined);
    });
    async function submit() {
        if (!text.trim() || pending) return;
        const ticket = ++generation.current;
        wait(true);
        set(undefined);
        // Native sorting overrides smart ordering. Native facets can narrow the result to one style.
        const constrained = ['sort', 'facets', 'category', 'color', 'size', 'price'].some((key) => params.has(key));
        const answer = await ask('search', text.trim(), share && !constrained);
        if (ticket !== generation.current) return;
        wait(false);
        set(answer);
        if (answer.query) {
            change('');
            const url = new URLSearchParams(params);
            url.set('q', answer.query);
            url.delete('page');
            router.push('/search?' + url, {scroll: false});
        }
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
                <button disabled={pending || !text.trim()}>{pending ? t('loading') : t('smart')}</button>
            </div>
            <div role="status">
                {external && <Privacy enabled share={share} set={consent} />}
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
