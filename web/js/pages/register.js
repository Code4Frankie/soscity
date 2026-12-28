export function init(ctx) {
  const { doc, ui, api, session, go } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  const phoneForm = $('phone-form');
  const registerForm = $('register-form');

  phoneForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = $('r-phone').value.trim();
    if (!phone) { ui.say(notice, 'error', 'Enter your mobile number.'); return; }
    ui.busy($('r-send'), true);
    try {
      const sent = await api.post('/auth/otp/request', { phone, purpose: 'register' });
      phoneForm.hidden = true;
      registerForm.hidden = false;
      $('r-code').focus();
      ui.say(notice, 'info', sent.demoCode ? `${sent.message} Demo code: ${sent.demoCode}` : sent.message);
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('r-send'), false);
    }
  });

  $('r-back').addEventListener('click', () => {
    ui.hide(notice);
    registerForm.hidden = true;
    phoneForm.hidden = false;
    $('r-phone').focus();
  });

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('r-code').value.trim();
    const password = $('r-pw').value;
    if (!/^\d{6}$/.test(code)) { ui.say(notice, 'error', 'Enter the 6-digit code from the SMS.'); return; }
    if (password.length < 10) { ui.say(notice, 'error', 'Your password needs at least 10 characters.'); return; }
    if (password !== $('r-pw2').value) { ui.say(notice, 'error', 'The two passwords do not match.'); return; }

    const body = {
      phone: $('r-phone').value.trim(), code, password,
      accountType: doc.querySelector('input[name="accountType"]:checked').value,
    };
    const email = $('r-email').value.trim();
    if (email) body.email = email;

    ui.busy($('r-go'), true);
    try {
      const s = await api.post('/auth/register/provider', body);
      session.set(s, { keep: false });
      go('provider.html');
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('r-go'), false);
    }
  });
}
