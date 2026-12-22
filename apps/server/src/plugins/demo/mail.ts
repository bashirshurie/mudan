import { AccountRegistrationEvent, IdentifierChangeRequestEvent, OrderPlacedEvent, PasswordResetEvent, RequestContext } from '@vendure/core';
import { EmailEventListener, adminInviteHandler, adminPasswordResetHandler } from '@vendure/email-plugin';

function copy(ctx: RequestContext, path: string, en: string, so: string) {
    const somali = ctx.languageCode === 'so';
    const port = process.env.MUDAN_LAB === '1' ? 3011 : 3001;
    return {
        title: somali ? so : en,
        notice: somali ? 'Tijaabo jaamacadeed oo keliya. Lacag dhab ah lama bixinayo.' :
            'University simulation only. No real payment.',
        url: 'http://127.0.0.1:' + port + (somali ? '/so/' : '/en/') + path,
    };
}

export const demoEmailHandlers = [
    adminInviteHandler, adminPasswordResetHandler,
    new EmailEventListener('email-verification').on(AccountRegistrationEvent)
        .filter(e => !!e.user.getNativeAuthenticationMethod(false)?.verificationToken)
        .setRecipient(e => e.user.identifier).setFrom('{{ fromAddress }}').setSubject('MUDAN · {{ title }}')
        .setTemplateVars(e => copy(e.ctx, 'verify?token=' + e.user.getNativeAuthenticationMethod().verificationToken,
            'Verify your email address', 'Xaqiiji iimaylkaaga')),
    new EmailEventListener('password-reset').on(PasswordResetEvent)
        .setRecipient(e => e.user.identifier).setFrom('{{ fromAddress }}').setSubject('MUDAN · {{ title }}')
        .setTemplateVars(e => copy(e.ctx, 'reset-password?token=' + e.user.getNativeAuthenticationMethod().passwordResetToken,
            'Reset your password', 'Beddel erayga sirta ah')),
    new EmailEventListener('email-address-change').on(IdentifierChangeRequestEvent)
        .setRecipient(e => e.user.getNativeAuthenticationMethod().pendingIdentifier!)
        .setFrom('{{ fromAddress }}').setSubject('MUDAN · {{ title }}')
        .setTemplateVars(e => copy(e.ctx, 'account/verify-email?token=' + e.user.getNativeAuthenticationMethod().identifierChangeToken,
            'Confirm your new email address', 'Xaqiiji iimaylkaaga cusub')),
    new EmailEventListener('order-confirmation').on(OrderPlacedEvent)
        .filter(e => !!e.order.customer).setRecipient(e => e.order.customer!.emailAddress)
        .setFrom('{{ fromAddress }}').setSubject('MUDAN · {{ title }}')
        .setTemplateVars(e => copy(e.ctx, 'order-confirmation/' + e.order.code,
            'View demo order ' + e.order.code, 'Eeg dalabka tijaabada ah ' + e.order.code)),
];
