// Set apiBase to your deployed API origin (no trailing slash) at deploy time.
// On your own computer it finds the local API by itself.
window.SOSCITY_CONFIG = {
  apiBase: ['localhost', '127.0.0.1'].includes(window.location.hostname) ? `http://${window.location.hostname}:4000` : 'https://sosemergency-api.onrender.com',
};
