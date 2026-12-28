// Starter lists, owned by the project (not the database). Extend by editing this file and releasing a new version.
const group = (slug, name, items) => ({ slug, name, items });

export const categoryGroups = [
  group('vehicle-help', 'Vehicle help', [
    ['towing-recovery', 'Towing & recovery'], ['auto-mechanic', 'Auto mechanic'],
    ['mobile-mechanic', 'Mobile mechanic (comes to you)'], ['vulcanizer-tyres', 'Vulcanizer & tyres'],
    ['auto-electrician', 'Auto electrician'], ['battery-jump-start', 'Battery & jump-start'],
    ['fuel-delivery', 'Fuel delivery'], ['car-lockout', 'Car lockout'],
  ]),
  group('medical', 'Medical & health', [
    ['ambulance', 'Ambulance'], ['hospital-emergency', 'Hospital emergency unit'],
    ['doctor-on-call', 'Doctor on call'], ['pharmacy-24h', '24-hour pharmacy'],
    ['dental-emergency', 'Dental emergency'], ['diagnostic-lab', 'Diagnostic lab'],
  ]),
  group('security', 'Security', [
    ['security-guards', 'Security guards'], ['alarm-cctv', 'Alarm & CCTV'],
    ['escort-protection', 'Escort & close protection'], ['kidnapped-missing', 'Kidnapped or missing person'],
  ]),
  group('fire-rescue', 'Fire & rescue', [
    ['fire-service', 'Fire service'], ['rescue-recovery', 'Rescue & recovery'],
  ]),
  group('home-emergency', 'Home emergencies', [
    ['plumber', 'Plumber'], ['electrician', 'Electrician'], ['locksmith', 'Locksmith'],
    ['generator-repair', 'Generator repair'], ['ac-repair', 'AC & refrigeration repair'],
    ['pest-control', 'Pest control'],
  ]),
  group('government', 'Government & public services', [
    ['gov-police', 'Police'], ['gov-road-safety', 'Road safety'],
    ['gov-emergency-management', 'Emergency management agency'], ['gov-health', 'Public health services'],
    ['gov-utilities', 'Power & water utilities'],
  ]),
  group('other', 'Other', [
    ['legal-aid', 'Emergency legal help'], ['other-emergency', 'Other emergency service'],
  ]),
];

/** Flat list for the API: groups have parentSlug null; items point at their group. */
export const categories = categoryGroups.flatMap((g) => [
  { slug: g.slug, name: g.name, parentSlug: null },
  ...g.items.map(([slug, name]) => ({ slug, name, parentSlug: g.slug })),
]);

/** Providers pick from these only (not from the groups). */
export const leafCategorySlugs = new Set(categoryGroups.flatMap((g) => g.items.map(([slug]) => slug)));

/** Lives depend on who answers these, so adding one always goes back to staff for review. */
export const sensitiveCategories = new Set(['kidnapped-missing']);

const city = (slug, name, areas) => ({ slug, name, areas: areas.map(([s, n]) => ({ slug: s, name: n })) });

export const cities = [
  city('lagos', 'Lagos', [
    ['ikeja', 'Ikeja'], ['ketu-ojota', 'Ketu & Ojota'], ['maryland', 'Maryland'], ['gbagada', 'Gbagada'],
    ['yaba', 'Yaba'], ['surulere', 'Surulere'], ['mushin', 'Mushin'], ['oshodi', 'Oshodi'], ['agege', 'Agege'],
    ['alimosho', 'Alimosho'], ['apapa', 'Apapa'], ['victoria-island', 'Victoria Island'], ['ikoyi', 'Ikoyi'],
    ['lekki', 'Lekki'], ['ajah', 'Ajah'], ['festac', 'Festac'], ['ojo', 'Ojo'], ['ikorodu', 'Ikorodu'],
    ['epe', 'Epe'], ['badagry', 'Badagry'],
  ]),
  city('abuja', 'Abuja', [
    ['central-business-district', 'Central Business District'], ['garki', 'Garki'], ['wuse', 'Wuse'],
    ['maitama', 'Maitama'], ['asokoro', 'Asokoro'], ['jabi', 'Jabi'], ['utako', 'Utako'],
    ['life-camp', 'Life Camp'], ['gwarinpa', 'Gwarinpa'], ['kubwa', 'Kubwa'], ['apo', 'Apo'],
    ['lokogoma', 'Lokogoma'], ['lugbe', 'Lugbe'], ['nyanya', 'Nyanya'], ['karu', 'Karu'],
    ['gwagwalada', 'Gwagwalada'], ['kuje', 'Kuje'], ['bwari', 'Bwari'],
  ]),
];

export const areaSlugsByCity = new Map(cities.map((c) => [c.slug, new Set(c.areas.map((a) => a.slug))]));
