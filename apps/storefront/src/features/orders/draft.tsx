'use client';

import {useTranslations} from 'next-intl';
import {useState} from 'react';

export function Draft({code}: {code: string}) {
    const t = useTranslations('Receipt');
    const [status, setStatus] = useState('');
    const text = t('draft',{code});
    return <details>
        <summary>{t('preview')}</summary>
        <p>{t('local')}</p>
        <blockquote>{text}</blockquote>
        <button type="button" className="link" onClick={async () => {
            try {await navigator.clipboard.writeText(text); setStatus('copied');}
            catch {setStatus('manual');}
        }}>{t('copy')}</button>
        <span role="status">{status && t(status)}</span>
    </details>;
}
