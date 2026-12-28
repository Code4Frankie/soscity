export function init(ctx) {
  const { doc, ui, api, session, go } = ctx;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  const forms = { customer: $('customer-form'), staff: $('staff-form') };
  const modeButtons = { customer: $('mode-customer'), staff: $('mode-staff') };
  let step = 'phone';

  function setMode(mode) {
    for (const m of ['customer', 'staff']) {
      forms[m].hidden = m !== mode;
      modeButtons[m].setAttribute('aria-pressed', String(m === mode));
    }
    ui.hide(notice);
  }
  function showStep(next) {
    step = next;
    $('step-phone').hidden = next !== 'phone';
    $('step-code').hidden = next !== 'code';
    (next === 'code' ? $('c-code') : $('c-phone')).focus();
  }
  // Ticked for BangaSOS, where being signed out could cost time. Otherwise it is the person's choice.
  const forSos = new URLSearchParams(ctx.win.location.search).get('next') === 'bangasos.html';
  $('c-keep').checked = forSos;
  $('urgent').hidden = !forSos; // someone who pressed the red circle must not meet only a form
  modeButtons.customer.addEventListener('click', () => setMode('customer'));
  modeButtons.staff.addEventListener('click', () => setMode('staff'));
  $('c-back').addEventListener('click', () => { ui.hide(notice); showStep('phone'); });

  forms.customer.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = step === 'phone' ? $('c-send') : $('c-verify');
    const phone = $('c-phone').value.trim();
    if (!phone) { ui.say(notice, 'error', 'Enter your mobile number.'); return; }
    ui.busy(button, true);
    try {
      if (step === 'phone') {
        const sent = await api.post('/auth/otp/request', { phone, purpose: 'login' });
        showStep('code');
        ui.say(notice, 'info', sent.demoCode ? `${sent.message} Demo code: ${sent.demoCode}` : sent.message);
      } else {
        const code = $('c-code').value.trim();
        if (!/^\d{6}$/.test(code)) { ui.say(notice, 'error', 'Enter the 6-digit code from the SMS.'); return; }
        const s = await api.post('/auth/otp/verify', { phone, code });
        session.set(s, { keep: $('c-keep').checked });
        go(ctx.landing(s.user));
      }
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy(button, false);
    }
  });

  forms.staff.addEventListener('submit', async (e) => {
    e.preventDefault();
    const identifier = $('s-id').value.trim();
    const password = $('s-pw').value;
    if (!identifier || !password) { ui.say(notice, 'error', 'Enter your phone or email, and your password.'); return; }
    ui.busy($('s-go'), true);
    try {
      const s = await api.post('/auth/login', { identifier, password });
      session.set(s, { keep: $('s-keep').checked });
      go(ctx.landing(s.user));
    } catch (err) {
      ctx.fail(err, notice);
    } finally {
      ui.busy($('s-go'), false);
    }
  });
}
