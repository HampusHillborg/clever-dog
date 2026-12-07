import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCEPT_INVITE_PATH, inviteDeepLinkPath, parseActivationLink } from '../src/lib/accountActivation.ts';

test('activation needs explicit credentials from the link, not an existing session',()=>{
  assert.equal(parseActivationLink('',''),null);
  assert.equal(parseActivationLink('?type=invite',''),null);
  assert.equal(parseActivationLink('','#type=invite&access_token=fixture'),null);
  assert.equal(parseActivationLink('','#type=signup&access_token=fixture&refresh_token=fixture'),null);
  assert.equal(parseActivationLink('','#type=invite&error_code=otp_expired'),null);
});
test('recognizes the explicit invite and recovery link formats',()=>{
  assert.deepEqual(parseActivationLink('','#type=invite&access_token=fixture-a&refresh_token=fixture-b'),{kind:'invite',accessToken:'fixture-a',refreshToken:'fixture-b'});
  assert.deepEqual(parseActivationLink('?type=recovery&token_hash=fixture',''),{kind:'recovery',tokenHash:'fixture'});
});
test('native invitation URLs target the same callback and arbitrary routes are not opened',()=>{
  assert.equal(inviteDeepLinkPath('cleverdog://login/accept-invite#type=invite'),ACCEPT_INVITE_PATH+'#type=invite');
  assert.equal(inviteDeepLinkPath('https://cleverdog.se/login/accept-invite'),ACCEPT_INVITE_PATH);
  assert.equal(inviteDeepLinkPath('cleverdog://kund'),'/kund');
  assert.equal(inviteDeepLinkPath('https://other.invalid/login/accept-invite'),null);
  assert.equal(inviteDeepLinkPath('cleverdog://admin'),null);
});
