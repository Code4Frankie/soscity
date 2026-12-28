const ACTIONS = [
  'auth.otp_requested', 'auth.login_succeeded', 'auth.login_failed', 'auth.login_blocked', 'auth.account_locked',
  'auth.password_changed', 'auth.password_reset', 'auth.session_refreshed', 'auth.logout', 'auth.logout_all', 'user.registered',
  'provider.profile_saved', 'provider.profile_submitted',
  'admin.provider_viewed', 'admin.provider_approved', 'admin.provider_rejected', 'admin.provider_suspended',
  'admin.provider_reinstated', 'admin.created',
  'admin.listing_created', 'admin.listing_updated', 'admin.listing_hidden', 'admin.listing_shown',
  'complaint.received', 'admin.complaints_viewed', 'admin.complaint_resolved',
  'request.created', 'request.accepted', 'request.released', 'request.completed', 'request.cancelled', 'request.widened',
  'circle.created', 'circle.invite_made', 'circle.joined', 'circle.left', 'circle.member_removed',
  'circle.asked', 'circle.approved', 'circle.declined', 'circle.leader_changed', 'user.contact_phone_set',
  'circle.alert_raised', 'circle.alert_answered', 'circle.alert_ended',
];

export async function init(ctx) {
  const { doc, ui, api } = ctx;
  if (!ctx.require(['admin'])) return;
  const $ = (id) => doc.getElementById(id);
  const notice = $('notice');
  let cursor = null;
  let query = new URLSearchParams();

  for (const a of ACTIONS) $('f-action').append(ui.h('option', { value: a, text: a }));

  const short = (v) => (v ? `${String(v).slice(0, 8)}...` : '');
  const when = (iso) => new Date(iso).toLocaleString();

  async function load(reset) {
    if (reset) { cursor = null; ui.clear($('entries').querySelector('tbody')); }
    const params = new URLSearchParams(query);
    params.set('limit', '50');
    if (cursor) params.set('cursor', cursor);
    try {
      const page = await api.get(`/admin/audit?${params}`, { auth: true });
      const body = $('entries').querySelector('tbody');
      for (const e of page.entries) {
        const details = e.meta ? Object.entries(e.meta).map(([k, v]) => `${k}: ${v}`).join(', ') : '';
        body.append(ui.h('tr', {},
          ui.h('td', { text: when(e.at) }), ui.h('td', { text: e.actorRole }), ui.h('td', { text: e.action }),
          ui.h('td', { class: 'code', text: e.targetType ? `${e.targetType} ${short(e.targetRef)}` : '' }),
          ui.h('td', { text: details }), ui.h('td', { class: 'code', text: short(e.requestId) })));
      }
      cursor = page.nextCursor;
      $('more').hidden = !cursor;
      $('entries').hidden = body.children.length === 0;
      $('empty').hidden = body.children.length > 0;
    } catch (err) {
      ctx.fail(err, notice);
    }
  }

  $('filters').addEventListener('submit', (e) => {
    e.preventDefault();
    query = new URLSearchParams();
    if ($('f-action').value) query.set('action', $('f-action').value);
    if ($('f-role').value) query.set('actorRole', $('f-role').value);
    for (const [id, key] of [['f-from', 'from'], ['f-to', 'to']]) {
      if ($(id).value) query.set(key, new Date($(id).value).toISOString());
    }
    ui.hide(notice);
    load(true);
  });
  $('more').addEventListener('click', () => load(false));
  await load(true);
}
