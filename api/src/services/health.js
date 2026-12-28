export function healthStatus(env, phoneCodesAvailable = false, email = false, emailCodes = false) {
  return { status: 'ok', version: env.APP_VERSION, demoMode: env.DEMO_MODE, phoneCodes: phoneCodesAvailable, email, emailCodes };
}
