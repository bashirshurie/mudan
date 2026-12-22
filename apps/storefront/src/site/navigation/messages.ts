import type {MessageLoaders} from '@/platform/i18n/messages';

export const navigationMessageLoaders: MessageLoaders = {
    en: () => import('./messages/en.json'),
    so: () => import('./messages/so.json'),
};
