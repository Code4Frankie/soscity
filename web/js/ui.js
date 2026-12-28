/** DOM helpers. Text is only ever set with textContent / text nodes, never as HTML. */
export function createUi(doc) {
  const h = (tag, props = {}, ...kids) => {
    const el = doc.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'text') el.textContent = value;
      else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, String(value));
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === undefined || kid === null || kid === false) continue;
      el.append(typeof kid === 'object' && kid.nodeType ? kid : doc.createTextNode(String(kid)));
    }
    return el;
  };

  /** Shows a message in a notice region. Errors take focus so screen readers announce them. */
  const say = (region, kind, text) => {
    region.className = `notice notice-${kind}`;
    region.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    region.textContent = text;
    region.hidden = false;
    if (kind === 'error') region.focus();
  };
  const hide = (region) => { region.hidden = true; region.textContent = ''; };
  const busy = (button, on) => { button.disabled = on; button.setAttribute('aria-busy', String(on)); };
  const clear = (el) => el.replaceChildren();

  return { h, say, hide, busy, clear };
}

export const label = {
  status: {
    draft: 'Draft (not visible to customers)',
    pending_review: 'Waiting for review',
    verified: 'Verified',
    suspended: 'Suspended',
  },
  request: {
    open: 'Waiting for a provider', accepted: 'Accepted', completed: 'Finished', cancelled: 'Cancelled', expired: 'No answer',
  },
  complaint: {
    unsafe: 'Unsafe or threatening', did_not_come: 'Accepted but did not come', overcharged: 'Asked for too much money',
    wrong_number: 'Wrong or dead phone number', not_genuine: 'Not a genuine service', other: 'Something else',
  },
  accountType: { corporate: 'Company', artisan: 'Individual or artisan' },
  days: ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};
