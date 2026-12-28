import mongoose from 'mongoose';
import { createMongoRepos } from '../../src/repositories/mongo.js';
import { User } from '../../src/models/User.js';
import { OtpChallenge } from '../../src/models/OtpChallenge.js';
import { Session } from '../../src/models/Session.js';
import { ProviderProfile } from '../../src/models/ProviderProfile.js';
import { ServiceRequest } from '../../src/models/ServiceRequest.js';
import { Circle } from '../../src/models/Circle.js';
import { CircleAlert } from '../../src/models/CircleAlert.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { runRepoContract } from '../helpers/repoContract.js';

// Runs only when you point it at a throwaway MongoDB:
//   MONGODB_TEST_URI="mongodb://localhost:27017/soscity_test" npm test
const uri = process.env.MONGODB_TEST_URI;

if (!uri) {
  test.skip('mongo repositories (set MONGODB_TEST_URI to run)', () => {});
} else {
  beforeAll(async () => {
    mongoose.set('sanitizeFilter', true); // the same setting server.js uses
    await mongoose.connect(uri);
    await Promise.all([User.init(), OtpChallenge.init(), Session.init(), ProviderProfile.init(), ServiceRequest.init(), Circle.init(), CircleAlert.init(), AuditLog.init()]);
  });
  afterAll(async () => { await mongoose.disconnect(); });
  runRepoContract('mongo', async () => {
    await Promise.all([User.deleteMany({}), OtpChallenge.deleteMany({}), Session.deleteMany({}), ProviderProfile.deleteMany({}), ServiceRequest.deleteMany({}), Circle.deleteMany({}), CircleAlert.deleteMany({}), AuditLog.deleteMany({})]);
    return createMongoRepos();
  });
}
