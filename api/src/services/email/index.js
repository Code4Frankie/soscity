import nodemailer from 'nodemailer';

/**
 * Email is a thin port: { enabled, send({ to, subject, text }) }.
 * 'smtp' works with any email company: they all give an SMTP address, user name and password.
 */
export function createEmail(env, { createTransport = nodemailer.createTransport } = {}) {
  if (env.EMAIL_PROVIDER === 'memory') {
    const messages = [];
    return { enabled: true, messages, async send(m) { messages.push(m); } };
  }
  if (env.EMAIL_PROVIDER === 'smtp') {
    const transport = createTransport(
      { url: env.SMTP_URL, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000, disableFileAccess: true, disableUrlAccess: true },
      { from: env.EMAIL_FROM },
    );
    // Plain text only: light on data, and nothing a provider typed can turn into a link or a picture.
    return { enabled: true, async send({ to, subject, text }) { await transport.sendMail({ to, subject, text }); } };
  }
  return { enabled: false, async send() { throw new Error('Email is not configured'); } };
}
