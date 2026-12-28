export function init(ctx) {
  const { doc, ui, api, session, go } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');

  function show(form) {
    $('phone-form').hidden = form !== 'phone';
    $('reset-form').hidden = form !== 'reset';
    (form === 'phone' ? $('p-phone') : $('p-code')).focus();
  }
  $('p-back').addEventListener('click', () => { ui.hide(notice); show('phone'); });

  $('phone-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = $('p-phone').value.trim();
    if (!phone) { ui.say(notice, 'error', 'Enter your mobile number.'); return; }
    ui.busy($('p-send'), true);
    try {
      const sent = await api.post('/auth/otp/request', { phone, purpose: 'reset' });
      show('reset');
      ui.say(notice, 'info', sent.demoCode ? `${sent.message} Demo code: ${sent.demoCode}` : sent.message);
    } catch (err) { ctx.fail(err, notice); } finally { ui.busy($('p-send'), false); }
  });

  $('reset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('p-code').value.trim();
    const newPassword = $('p-pw').value;
    if (!/^\d{6}$/.test(code)) { ui.say(notice, 'error', 'Enter the 6-digit code from the SMS.'); return; }
    if (newPassword.length < 10) { ui.say(notice, 'error', 'Your password needs at least 10 characters.'); return; }
    if (newPassword !== $('p-pw2').value) { ui.say(notice, 'error', 'The two passwords do not match.'); return; }
    ui.busy($('p-go'), true);
    try {
      const s = await api.post('/auth/password/reset', { phone: $('p-phone').value.trim(), code, newPassword });
      session.set(s, { keep: false });
      go(ctx.landing(s.user));
    } catch (err) { ctx.fail(err, notice); } finally { ui.busy($('p-go'), false); }
  });
}
