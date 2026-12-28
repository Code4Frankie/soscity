/** Test double: keeps messages in memory so tests never need the network. */
export function createMemorySms() {
  const messages = [];
  return {
    enabled: true,
    messages,
    async send(to, text) {
      const phones = [to].flat();
      for (const phone of phones) messages.push({ phone, text });
      return phones;
    },
    lastCode(phone) {
      const m = [...messages].reverse().find((x) => x.phone === phone && /code is \d{6}/.test(x.text));
      return m ? /code is (\d{6})/.exec(m.text)[1] : null;
    },
  };
}
