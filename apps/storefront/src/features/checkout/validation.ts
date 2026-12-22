import {email} from 'zod/mini';

export type CheckoutContact = {firstName: string; lastName: string; email: string; street: string};
type Message = 'firstNameRequired' | 'lastNameRequired' | 'nameTooLong' |
    'emailRequired' | 'invalidEmail' | 'emailTooLong' | 'streetRequired' | 'streetLength';
type Issues = Partial<Record<keyof CheckoutContact, Message>>;

// Match the Vendure demo resolver's trimmed names and address, and its Zod email rule.
const emailRule = email();
export function contactIssues(contact: CheckoutContact, delivery: boolean): Issues {
    const issues: Issues = {};
    for (const key of ['firstName', 'lastName'] as const) {
        const value = contact[key].trim();
        if (!value) issues[key] = key === 'firstName' ? 'firstNameRequired' : 'lastNameRequired';
        else if (value.length > 60) issues[key] = 'nameTooLong';
    }
    if (!contact.email.trim()) issues.email = 'emailRequired';
    else if (contact.email.length > 180) issues.email = 'emailTooLong';
    else if (!emailRule.safeParse(contact.email).success) issues.email = 'invalidEmail';
    if (delivery) {
        const street = contact.street.trim();
        if (!street) issues.street = 'streetRequired';
        else if (street.length < 4 || street.length > 160) issues.street = 'streetLength';
    }
    return issues;
}
