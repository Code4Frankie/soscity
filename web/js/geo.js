/** One reading from the phone, rounded to about a metre. Rejects when it is refused or unavailable. */
export const readPosition = (geo) => new Promise((resolve, reject) => {
  if (!geo) { reject(new Error('no location')); return; }
  geo.getCurrentPosition((p) => resolve({
    point: { lat: Number(p.coords.latitude.toFixed(5)), lng: Number(p.coords.longitude.toFixed(5)) },
    accuracy: Math.round(p.coords.accuracy),
  }), reject, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 });
});

export const mapLink = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
