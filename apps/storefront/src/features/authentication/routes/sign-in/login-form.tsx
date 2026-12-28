'use client';

import {useState, useTransition} from 'react';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import * as z from 'zod';
import {loginAction} from './actions';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {PasswordInput} from '@/components/ui/password-input';
import {Card, CardContent, CardFooter} from '@/components/ui/card';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Link } from '@/platform/i18n/navigation';
import {finishLogin, pendingSave, clearPending} from '@/features/products/favorite-session';
import {saveFlow} from '@/features/products/favorite-intent';
import {useLocale, useTranslations} from 'next-intl';

const loginSchema = (t: ReturnType<typeof useTranslations<'Auth'>>) => z.object({
    username: z.email(t('emailValidation')),
    password: z.string().min(1, t('passwordRequired')),
});

type LoginFormData = z.infer<ReturnType<typeof loginSchema>>;

interface LoginFormProps {
    redirectTo?: string;
}

export function LoginForm({redirectTo}: LoginFormProps) {
    const t = useTranslations('Auth');
    const demo = useTranslations('Demo');
    const locale = useLocale();
    const [isPending, startTransition] = useTransition();
    const [failed, setFailed] = useState(false);
    const [serverError, setServerError] = useState<string | null>(null);

    const form = useForm<LoginFormData>({
        resolver: zodResolver(loginSchema(t)),
        defaultValues: {
            username: '',
            password: '',
        },
    });

    const onSubmit = (data: LoginFormData) => {
        setServerError(null);

        startTransition(async () => {
            const formData = new FormData();
            formData.append('username', data.username);
            formData.append('password', data.password);
            if (redirectTo) {
                formData.append('redirectTo', redirectTo);
            }

            const intent = redirectTo === saveFlow ? pendingSave() : undefined;
            try {
                const result = await loginAction(undefined, formData, intent);
                if (result.path) {
                    clearPending();
                    finishLogin(locale, result.path, result.notice, intent);
                } else {
                    setFailed(true);
                    setServerError(result.error ?? t('tryAgain'));
                }
            } catch {
                setFailed(true);
                setServerError(t('tryAgain'));
            }
        });
    };

    const registerHref = redirectTo
        ? `/register?redirectTo=${encodeURIComponent(redirectTo)}`
        : '/register';

    return (
        <Card>
            <Form {...form}>
                <form method="post" onSubmit={form.handleSubmit(onSubmit)}>
                    <CardContent className="space-y-4">
                        {redirectTo === saveFlow && <p role="status">{t(failed ? 'saveAgain' : 'saveNotice')}</p>}
                        <FormField
                            control={form.control}
                            name="username"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>{t('email')}</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="email"
                                            placeholder="ali@example.com"
                                            disabled={isPending}
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />

                        <FormField
                            control={form.control}
                            name="password"
                            render={({field}) => (
                                <FormItem>
                                    <div className="flex items-center justify-between">
                                        <FormLabel>{t('password')}</FormLabel>
                                        <Link
                                            href="/forgot-password"
                                            className="text-muted-foreground hover:text-primary text-sm"
                                        >
                                            {t('forgotPassword')}
                                        </Link>
                                    </div>

                                    <FormControl>
                                        <PasswordInput
                                            placeholder="••••••••"
                                            disabled={isPending}
                                            {...field}
                                        />
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />

                        {serverError && (
                            <div role="alert" className="text-sm text-destructive">
                                {serverError}
                            </div>
                        )}
                        <Button type="submit" className="w-full" disabled={isPending}>
                            {isPending ? t('signingIn') : t('signIn')}
                        </Button>
                    </CardContent>
                    <CardFooter className="flex flex-col space-y-4 mt-2">
                        {redirectTo === '/checkout' && !isPending &&
                            <a className="text-sm underline" href={`/${locale}/checkout`}>{demo('returnCheckout')}</a>}
                        <div className="text-muted-foreground text-sm text-center">
                            {t('noAccount')}{' '}
                            <Link href={registerHref} className="hover:text-primary underline">
                                {t('register')}
                            </Link>
                        </div>
                    </CardFooter>
                </form>
            </Form>
        </Card>
    );
}
