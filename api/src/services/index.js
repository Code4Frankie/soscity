import { recordAudit } from './audit.js';
import { createPasswordService } from './password.js';
import { createOtpService } from './otp.js';
import { createTokenService } from './tokens.js';
import { createAuthService } from './auth.js';
import { createProviderProfileService } from './providerProfile.js';
import { createAdminProviderService, createAuditViewService } from './adminProviders.js';
import { createDirectoryService } from './directory.js';
import { createListingService } from './listings.js';
import { createRequestService } from './requests.js';
import { createCircleService } from './circles.js';
import { createComplaintService } from './complaints.js';
import { createMessenger } from './messenger.js';
import { createNotifications } from './notifications.js';
import { createAuthenticate, createIdentify } from '../middleware/auth.js';

/** Wires services to repositories. Tests pass in-memory repositories; the server passes MongoDB ones. */
export function buildServices({ env, logger, deps, secret }) {
  const clock = deps.clock ?? (() => new Date());
  const { userRepo, otpRepo, sessionRepo, profileRepo, requestRepo, circleRepo, alertRepo, complaintRepo, counterRepo, auditModel, sms, email } = deps;

  const audit = ({ ctx, ...entry }) => recordAudit(
    auditModel,
    { ...entry, ip: ctx?.ip, requestId: ctx?.requestId },
    { ipSalt: env.AUDIT_IP_SALT ?? 'development-only-salt', isTestData: env.DEMO_MODE },
  );

  const messenger = createMessenger({ sms, email, counterRepo, dailyLimit: env.SMS_DAILY_LIMIT, logger, clock });
  const notifications = createNotifications({
    messenger, userRepo, requestRepo, alertRepo, webUrl: env.webUrl, staffEmail: env.STAFF_ALERT_EMAIL, clock,
  });
  const passwords = createPasswordService({ rounds: env.BCRYPT_ROUNDS });
  const tokens = createTokenService({
    secret, accessTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS, refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    sessionRepo, userRepo, clock,
  });
  const otp = createOtpService({ otpRepo, messenger, secret, demoMode: env.DEMO_MODE, logger, clock });
  const phoneCodesAvailable = sms.enabled || env.DEMO_MODE;
  const emailCodesAvailable = email.enabled || env.DEMO_MODE;
  const auth = createAuthService({
    userRepo, otp, passwords, tokens, audit, notifications, logger, phoneCodesAvailable, emailCodesAvailable, markTestData: env.DEMO_MODE, clock,
  });
  const profiles = createProviderProfileService({ profileRepo, userRepo, audit, notifications, markTestData: env.DEMO_MODE, clock });
  const adminProviders = createAdminProviderService({ profileRepo, userRepo, audit, notifications, clock });
  const directory = createDirectoryService({ profileRepo, clock });
  const listings = createListingService({ profileRepo, audit, markTestData: env.DEMO_MODE, clock });
  const requests = createRequestService({ requestRepo, profileRepo, audit, notifications, markTestData: env.DEMO_MODE, clock });
  const complaints = createComplaintService({ complaintRepo, profileRepo, counterRepo, audit, notifications, markTestData: env.DEMO_MODE, clock });
  const circles = createCircleService({
    circleRepo, alertRepo, userRepo, audit, notifications, textsOn: messenger.textsOn, emailOn: messenger.emailOn, markTestData: env.DEMO_MODE, clock,
  });
  const auditView = createAuditViewService({ auditModel });
  const authenticate = createAuthenticate({ tokens, userRepo });

  const identify = createIdentify({ tokens, userRepo });

  return {
    auth, profiles, adminProviders, auditView, directory, listings, requests, circles, complaints, messenger,
    authenticate, identify, tokens, passwords, phoneCodesAvailable, emailCodesAvailable,
  };
}
