'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {useTranslations} from 'next-intl';
import {Button} from '@/components/ui/button';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@/components/ui/card';
import {sessionChannel} from '@/features/products/favorite-session';
import {communicationPreferences} from './preferences';

type Preferences = NonNullable<Awaited<ReturnType<typeof communicationPreferences>>>;
type Changes = Partial<Record<'email' | 'whatsapp', boolean>>;

export function CommunicationForm() {
    const account = useTranslations('Account');
    const t = (key: string) => account(`preferences.${key}`);
    const [data, setData] = useState<Preferences>();
    const [changes, setChanges] = useState<Changes>({});
    const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'unavailable' | 'error'>('loading');
    const request = useRef(0);

    const refresh = useCallback(async () => {
        const id = ++request.current;
        const result = await communicationPreferences();
        if (id !== request.current) return;
        setData(result ?? undefined);
        setChanges({});
        setStatus(result ? 'ready' : 'unavailable');
    }, []);

    useEffect(() => {
        const channel = sessionChannel();
        function clear() {
            ++request.current;
            setData(undefined);
            setChanges({});
            setStatus('loading');
        }
        // The existing site-wide session listener handles reload on cross-tab
        // changes and history restoration. Clear immediately without interrupting logout.
        void refresh();
        window.addEventListener('pagehide', clear);
        window.addEventListener('mudan-session', clear);
        channel?.addEventListener('message', clear);
        return () => {
            ++request.current;
            window.removeEventListener('pagehide', clear);
            window.removeEventListener('mudan-session', clear);
            channel?.removeEventListener('message', clear);
        };
    }, [refresh]);

    async function save() {
        if (!data || status === 'saving') return;
        setStatus('saving');
        const id = ++request.current;
        const result = await communicationPreferences({...changes, revision: data.revision});
        if (id !== request.current) return;
        setData(result ?? undefined);
        setChanges({});
        setStatus(result ? 'saved' : 'error');
    }

    return <Card>
        <CardHeader>
            <CardTitle>{t('title')}</CardTitle>
            <CardDescription>{t('notice')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
            {data?.choices.map(row => {
                const medium = row.medium === 'email' ? 'email' : 'whatsapp';
                const selected = changes[medium] ?? row.choice;
                return <fieldset key={medium} disabled={!row.available || status === 'saving'}
                                 className="min-w-0 space-y-2 border-b pb-4">
                    <legend className="mb-1 text-sm font-medium">{t(medium)}</legend>
                    <p className="text-sm text-muted-foreground">
                        {row.choice == null ? t('none') : row.choice ? t('in') : t('out')}
                    </p>
                    {row.available ? <div className="flex flex-wrap gap-3">
                        {[true, false].map(value => <label key={String(value)}
                            className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-checked:border-primary has-checked:bg-muted has-focus-visible:ring-2">
                            <input type="radio" name={medium} checked={selected === value}
                                   className="size-4 accent-primary"
                                   onChange={() => {
                                       const next = {...changes};
                                       if (row.choice === value) delete next[medium];
                                       else next[medium] = value;
                                       setChanges(next);
                                       setStatus('ready');
                                   }} />
                            {value ? t('yes') : t('no')}
                        </label>)}
                    </div> : <p className="text-sm">{medium === 'email' ? t('needEmail') : t('needPhone')}</p>}
                </fieldset>;
            })}
            <div className="flex flex-wrap items-center gap-3">
                {data && <Button type="button" disabled={!Object.keys(changes).length || status === 'saving'}
                                onClick={save}>{t(status === 'saving' ? 'saving' : 'save')}</Button>}
                <span role="status" className="text-sm">
                    {status !== 'ready' && status !== 'saving' && t(status)}
                </span>
                {(status === 'error' || status === 'unavailable') &&
                    <Button type="button" variant="outline" onClick={() => { setStatus('loading'); void refresh(); }}>
                        {t('retry')}
                    </Button>}
            </div>
        </CardContent>
    </Card>;
}
