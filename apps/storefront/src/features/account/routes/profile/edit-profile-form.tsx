'use client';

import {digitsOnly} from '@/platform/phone';
import { useActionState, useEffect, useState } from 'react';
import { updateCustomerAction } from './actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {useTranslations} from 'next-intl';

interface EditProfileFormProps {
    customer: {
        firstName: string;
        lastName: string;
        phoneNumber?: string | null;
    } | null;
}

export function EditProfileForm({ customer }: EditProfileFormProps) {
    const t = useTranslations('Account');
    const [invalid, setInvalid] = useState(false);
    const [state, formAction, isPending] = useActionState(updateCustomerAction, undefined);

    useEffect(() => {
        if (state?.success) {
            const form = document.getElementById('edit-profile-form') as HTMLFormElement;
            form?.reset();
        }
    }, [state?.success]);

    return (
        <Card>
            <CardHeader>
                <CardTitle>{t('personalInformation')}</CardTitle>
                <CardDescription>
                    {t('updatePersonalDetails')}
                </CardDescription>
            </CardHeader>
            <form id="edit-profile-form" action={formAction} onSubmit={e => { if (invalid) e.preventDefault(); }}>
                <CardContent className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="firstName">{t('firstName')}</Label>
                        <Input
                            id="firstName"
                            name="firstName"
                            type="text"
                            placeholder="Ali"
                            defaultValue={customer?.firstName || ''}
                            required
                            disabled={isPending}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="lastName">{t('lastName')}</Label>
                        <Input
                            id="lastName"
                            name="lastName"
                            type="text"
                            placeholder="Ahmed"
                            defaultValue={customer?.lastName || ''}
                            required
                            disabled={isPending}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="phoneNumber">{t('profilePhone')}</Label>
                        <Input id="phoneNumber" name="phoneNumber" type="tel" autoComplete="tel"
                               inputMode="numeric" placeholder="0612345678" aria-invalid={invalid}
                               aria-describedby={invalid ? 'phone-error' : undefined}
                               onChange={e => setInvalid(!digitsOnly(e.target.value) && e.target.value !== customer?.phoneNumber)}
                               defaultValue={customer?.phoneNumber ?? ''} disabled={isPending} />
                        {invalid && <p id="phone-error" role="alert">{t('phoneInvalid')}</p>}
                    </div>
                    {state?.error && (
                        <div role="alert" className="text-sm text-destructive">
                            {state.error}
                        </div>
                    )}
                    {state?.success && (
                        <div className="text-sm text-green-600">
                            {t('profileUpdated')}
                        </div>
                    )}
                    <Button type="submit" disabled={isPending}>
                        {isPending ? t('updating') : t('updateProfile')}
                    </Button>
                </CardContent>
            </form>
        </Card>
    );
}
