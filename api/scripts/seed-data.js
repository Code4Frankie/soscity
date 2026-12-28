// Demo providers for local development and demos only. Seeded as verified TEST DATA, with no password (they cannot sign in).
export const demoProviders = [
  { phone: '+2348020000001', accountType: 'corporate', profile: {
    displayName: 'Demo Rapid Tow Lagos', description: 'Demo listing. 24-hour towing and recovery across Lagos mainland and island.',
    categories: ['towing-recovery', 'rescue-recovery'], coverage: [{ city: 'lagos', citywide: true, areas: [] }],
    contactPhones: ['+2348020000001'], cacNumber: 'RC123456',
    availability: { is24Hours: true, emergencyCallouts: true, hours: [] } } },
  { phone: '+2348020000002', accountType: 'artisan', profile: {
    displayName: 'Demo Mobile Mechanic Ikeja', description: 'Demo listing. Mobile mechanic who comes to you.',
    categories: ['mobile-mechanic', 'battery-jump-start'], coverage: [{ city: 'lagos', citywide: false, areas: ['ikeja', 'maryland', 'ketu-ojota'] }],
    contactPhones: ['+2348020000002'],
    availability: { is24Hours: false, emergencyCallouts: true, hours: [{ day: 1, open: '08:00', close: '18:00' }, { day: 2, open: '08:00', close: '18:00' }] } } },
  { phone: '+2348020000003', accountType: 'corporate', profile: {
    displayName: 'Demo Care Ambulance Abuja', description: 'Demo listing. Ambulance and doctor on call.',
    categories: ['ambulance', 'doctor-on-call'], coverage: [{ city: 'abuja', citywide: true, areas: [] }],
    contactPhones: ['+2348020000003'], cacNumber: 'RC654321',
    availability: { is24Hours: true, emergencyCallouts: true, hours: [] } } },
  { phone: '+2348020000004', accountType: 'artisan', profile: {
    displayName: 'Demo Locksmith Wuse', description: 'Demo listing. Home and car lockouts.',
    categories: ['locksmith', 'car-lockout'], coverage: [{ city: 'abuja', citywide: false, areas: ['wuse', 'garki', 'maitama'] }],
    contactPhones: ['+2348020000004'],
    availability: { is24Hours: false, emergencyCallouts: true, hours: [{ day: 6, open: '09:00', close: '17:00' }] } } },
];
