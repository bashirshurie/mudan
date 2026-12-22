'use client'

import {ComponentProps, useTransition} from "react";
import {sessionChanged} from '@/features/products/favorite-session';
import {logoutAction} from '@/features/authentication/logout';
import {useRouter} from '@/platform/i18n/navigation';
import {useTranslations} from 'next-intl';

interface LoginButtonProps extends ComponentProps<'button'> {
    isLoggedIn: boolean;
}

export function LoginButton({isLoggedIn, ...props}: LoginButtonProps) {
    const t = useTranslations('Navigation');
    const [isPending, startTransition] = useTransition();
    const router = useRouter();

    return (
        <button {...props} aria-disabled={isPending}
                onClick={() => {
                    if (isLoggedIn) {
                        sessionChanged(false);
                        startTransition(async () => {
                            const home = await logoutAction();
                            sessionChanged();
                            location.replace(home);
                        })
                    } else {
                        router.push('/sign-in')
                    }
                }}>
            {isLoggedIn ? t('signOut') : t('signIn')}
        </button>
    )
}
