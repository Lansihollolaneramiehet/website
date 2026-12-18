import test from 'node:test';import assert from 'node:assert/strict';import {days,validateRequest,billing,cancellationFee,helsinkiMidnight} from '../src/domain.js';
test('nights exclude departure',()=>assert.deepEqual(days('2027-01-10','2027-01-12'),['2027-01-10','2027-01-11']));
test('zero nights rejected',()=>assert.throws(()=>days('2027-01-10','2027-01-10')));
test('over 90 nights rejected',()=>assert.throws(()=>days('2027-01-01','2027-05-01')));
test('invalid contact rejected',()=>assert.throws(()=>validateRequest({start:'2027-01-10',end:'2027-01-12',name:'A',email:'invalid',phone:'123'})));
test('billing requires terms',()=>assert.throws(()=>billing({billingName:'A',address:'B',postalCode:'00100',city:'Helsinki',billingEmail:'a@example.com'})));
test('winter midnight',()=>assert.equal(helsinkiMidnight('2027-01-01').toISOString(),'2026-12-31T22:00:00.000Z'));
test('summer midnight',()=>assert.equal(helsinkiMidnight('2027-07-01').toISOString(),'2027-06-30T21:00:00.000Z'));
test('cancel free over seven days',()=>assert.equal(cancellationFee(12000,'2027-02-10',new Date('2027-02-01T00:00:00Z')),0));
test('cancel 50 percent within seven days',()=>assert.equal(cancellationFee(12000,'2027-02-10',new Date('2027-02-08T00:00:00Z')),6000));

test('past reservation date rejected',()=>assert.throws(()=>validateRequest({start:'2020-01-01',end:'2020-01-02',name:'Testi',email:'test@example.com',phone:'0401234567'})));

test('invalid calendar date rejected',()=>assert.throws(()=>days('2027-02-30','2027-03-02')));
