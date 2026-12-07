import { beforeEach, describe, expect, it } from 'vitest';
import { OutcomeDetector } from '../content/outcome-detector';

describe('registration outcome detector', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('reports success for a page that confirms the account and has no form left', () => {
    document.body.innerHTML = `
      <h1>Your account has been created</h1>
      <p>Welcome to Example!</p>
      <a href="/logout">Log out</a>
    `;
    expect(OutcomeDetector.detect()).toBe('success');
  });

  it('reports failure for an invalid verification code message', () => {
    document.body.innerHTML = `
      <p>Invalid verification code. Please try again.</p>
      <input name="code" />
    `;
    expect(OutcomeDetector.detect()).toBe('failure');
  });

  it('stays unknown while the verification input is still visible', () => {
    document.body.innerHTML = `
      <p>Registration complete — verify your email</p>
      <input name="otp" />
    `;
    expect(OutcomeDetector.detect()).toBe('unknown');
  });

  it('stays unknown while the registration form is still on the page', () => {
    document.body.innerHTML = `
      <p>Registration complete!</p>
      <form>
        <input type="email" name="email" />
        <input type="password" name="password" />
        <button type="submit">Sign up</button>
      </form>
    `;
    expect(OutcomeDetector.detect()).toBe('unknown');
  });

  it('stays unknown for a neutral page', () => {
    document.body.innerHTML = '<p>Check your inbox to continue.</p>';
    expect(OutcomeDetector.detect()).toBe('unknown');
  });
});
