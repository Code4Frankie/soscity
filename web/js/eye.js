const NS = 'http://www.w3.org/2000/svg';

/** An eye. The line through it shows only while the password is on screen (see styles.css). */
function eye(doc) {
  const svg = doc.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of ['M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z', 'M4 20L20 4']) {
    const path = doc.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** Puts a show/hide button inside every password field on the page. */
export function addEyes({ doc, ui }) {
  for (const input of doc.querySelectorAll('input[type="password"]')) {
    const name = doc.querySelector(`label[for="${input.id}"]`).textContent.toLowerCase();
    const button = ui.h('button', { type: 'button', class: 'eye' });
    const show = (on) => {
      input.type = on ? 'text' : 'password';
      button.setAttribute('aria-label', `${on ? 'Hide' : 'Show'} ${name}`);
      button.classList.toggle('eye-on', on);
    };
    // A shown password must not be spell-checked, which can send it to the browser's maker.
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('autocapitalize', 'none');
    button.append(eye(doc));
    button.addEventListener('click', () => { show(input.type === 'password'); input.focus(); });
    input.form.addEventListener('submit', () => show(false)); // hidden again before it is sent
    show(false);
    const box = ui.h('div', { class: 'secret' });
    input.replaceWith(box);
    box.append(input, button);
  }
}
