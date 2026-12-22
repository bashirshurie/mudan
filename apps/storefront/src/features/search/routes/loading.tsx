'use client';
import {useTranslations} from 'next-intl';
export default function Loading() {
    return <p className="p-8" role="status">{useTranslations('Common')('loading')}</p>;
}
