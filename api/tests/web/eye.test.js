import { newApp, openPage, pageAs, providerSession, submit } from './helpers.js';

test.each([['signin.html', 1], ['register.html', 2], ['reset.html', 2], ['account.html', 3]])('every password field on %s has an eye button that shows and hides it', async (file, count) => {
  const t = newApp();
  const session = file === 'account.html' ? await providerSession(t) : null;
  const page = await pageAs(file, t, session);
  const boxes = [...page.doc.querySelectorAll('.secret')];
  expect(boxes).toHaveLength(count);
  expect(page.doc.querySelectorAll('input[type="password"]')).toHaveLength(count);
  for (const box of boxes) {
    const [input, eye] = box.children;
    input.value = 'my secret words';
    expect(eye.type).toBe('button');
    expect(eye.getAttribute('aria-label')).toMatch(/^Show .*password/);
    eye.click();
    expect(input.type).toBe('text');
    expect(input.value).toBe('my secret words');
    expect(eye.getAttribute('aria-label')).toMatch(/^Hide .*password/);
    eye.click();
    expect(input.type).toBe('password');
  }
});

test('a shown password is hidden again when the form is sent', async () => {
  const page = await openPage('signin.html', { app: newApp().app });
  page.doc.querySelector('.eye').click();
  submit(page.$('s-pw').form);
  expect(page.$('s-pw').type).toBe('password');
});
