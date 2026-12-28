import bcrypt from 'bcryptjs';

export function createPasswordService({ rounds = 12 } = {}) {
  // Compared against when an account does not exist, so timing does not reveal it.
  const dummy = bcrypt.hashSync('timing-equaliser-not-a-real-password', rounds);
  return {
    hash: (plain) => bcrypt.hash(plain, rounds),
    verify: async (plain, hash) => (hash ? bcrypt.compare(plain, hash) : false),
    async dummyVerify(plain) { await bcrypt.compare(plain, dummy); return false; },
  };
}
