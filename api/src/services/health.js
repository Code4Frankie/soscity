export function healthStatus(env) {
  return { status: 'ok', version: env.APP_VERSION, demoMode: env.DEMO_MODE };
}
