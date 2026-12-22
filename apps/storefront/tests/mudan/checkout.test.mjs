import test from 'node:test';
import assert from 'node:assert/strict';
import {contactIssues} from '../../src/features/checkout/validation.ts';

const details = {firstName: 'Demo', lastName: 'Student', email: 'test@example.invalid', street: 'Gate 4'};
test('the first invalid field follows the displayed field order', () => {
    assert.deepEqual(Object.entries(contactIssues({firstName:' ', lastName:'', email:'', street:'  '},true)),[
        ['firstName','firstNameRequired'], ['lastName','lastNameRequired'], ['email','emailRequired'], ['street','streetRequired'],
    ]);
});
test('match the server name, delivery and email rules', () => {
    assert.deepEqual(contactIssues({...details, firstName:'x'.repeat(61), lastName:' '.repeat(60),
        street:' abc ', email:'a..b@example.com'},true), {
        firstName:'nameTooLong', lastName:'lastNameRequired', street:'streetLength', email:'invalidEmail',
    });
    assert.equal(contactIssues({...details,email:'a'.repeat(181)+'@example.com'},true).email,'emailTooLong');
    assert.equal(contactIssues({...details,street:'x'.repeat(161)},true).street,'streetLength');
    assert.deepEqual(contactIssues({...details,firstName:'x'.repeat(60),street:' A123 '},true),{});
});
test('pickup clears delivery errors and corrections clear their own errors', () => {
    const invalid = {...details, street:'', email:'no-domain'};
    assert.deepEqual(contactIssues(invalid,false),{email:'invalidEmail'});
    assert.deepEqual(contactIssues({...invalid,email:details.email},false),{});
    assert.deepEqual(contactIssues(details,true),{});
});
