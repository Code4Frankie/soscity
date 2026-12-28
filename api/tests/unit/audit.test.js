import { recordAudit } from '../../src/services/audit.js';

const fakeModel = () => ({ created: [], async create(doc) { this.created.push(doc); return doc; } });

describe('recordAudit', () => {
  test('stores opaque refs, counts and a hashed ip', async () => {
    const model = fakeModel();
    await recordAudit(model, {
      actorRole: 'admin', actorRef: 'usr_12345678', action: 'provider.verified',
      targetType: 'provider', targetRef: 'prv_87654321', ip: '203.0.113.9', requestId: 'req-12345', meta: { count: 1, bulk: false },
    }, { ipSalt: 's'.repeat(16) });
    const [doc] = model.created;
    expect(doc.ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(doc)).not.toContain('203.0.113.9');
  });

  test('rejects free text and personal values in meta', async () => {
    await expect(recordAudit(fakeModel(), {
      actorRole: 'admin', action: 'provider.verified', meta: { note: 'called Ada on 0801' },
    })).rejects.toThrow(/codes only/);
  });

  test('rejects names or phone numbers as references', async () => {
    await expect(recordAudit(fakeModel(), {
      actorRole: 'admin', action: 'provider.verified', targetRef: 'Ada Obi',
    })).rejects.toThrow(/opaque/);
    await expect(recordAudit(fakeModel(), {
      actorRole: 'admin', action: 'provider.verified', actorRef: '+2348012345678',
    })).rejects.toThrow(/opaque/);
  });

  test('rejects badly formed actions', async () => {
    await expect(recordAudit(fakeModel(), { actorRole: 'admin', action: 'Whatever happened' })).rejects.toThrow(/action/);
  });

  test('short lower-case codes are allowed on named keys only, never free text', async () => {
    const ok = fakeModel();
    await recordAudit(ok, { actorRole: 'admin', action: 'admin.provider_rejected', meta: { reason: 'cannot_verify', from: 'pending_review', to: 'draft' } });
    expect(ok.created).toHaveLength(1);
    await expect(recordAudit(fakeModel(), { actorRole: 'admin', action: 'admin.provider_rejected', meta: { reason: 'Call Ada on 0801' } })).rejects.toThrow(/codes only/);
    await expect(recordAudit(fakeModel(), { actorRole: 'admin', action: 'admin.provider_rejected', meta: { name: 'ada' } })).rejects.toThrow(/codes only/);
    await expect(recordAudit(fakeModel(), { actorRole: 'admin', action: 'admin.provider_rejected', meta: { reason: 'x'.repeat(40) } })).rejects.toThrow(/codes only/);
  });
});
