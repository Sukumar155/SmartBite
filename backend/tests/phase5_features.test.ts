import request from 'supertest';
import app from '../src/app';
import { config } from '../src/config/env';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { calculateDistanceKm, getRouteDistanceAndEta } from '../src/services/locationService';

jest.setTimeout(30000);

describe('Phase 5 — Health, Default Address Promotion, Admin/Coupons/Reviews/Support & Location', () => {
  let rahulToken: string;
  let adminToken: string;
  let supportToken: string;

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const [cust, priya, admin, support] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'priya@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin@smartbite.com', password: 'Admin@123' }),
      request(app).post('/api/auth/login').send({ email: 'support@smartbite.com', password: 'Password@123' }),
    ]);

    rahulToken = cust.body.token;
    const priyaToken = priya.body.token;
    adminToken = admin.body.token;
    supportToken = support.body.token;
    void priyaToken;
  });

  it('1. GET /api/health reports healthy status and active DB connectivity', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.database).toBe('connected');
  });

  it('2. Deleting the default address promotes another remaining address as default across both tables', async () => {
    const firstRes = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        label: 'Secondary Promo Candidate',
        addressLine1: '100 Feet Road, Indiranagar',
        locality: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        latitude: 12.975,
        longitude: 77.641,
        isDefault: false,
      });
    expect(firstRes.status).toBe(201);
    const candidateId = firstRes.body.address.id;

    const secondRes = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        label: 'Temp Default To Delete',
        addressLine1: '12th Main, HAL 2nd Stage',
        locality: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560008',
        latitude: 12.978,
        longitude: 77.638,
        isDefault: true,
      });
    expect(secondRes.status).toBe(201);
    const deletedDefaultId = secondRes.body.address.id;

    const delRes = await request(app)
      .delete(`/api/users/addresses/${deletedDefaultId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.newDefaultAddressId).toBe(candidateId);

    const [uaCheck, addrCheck] = await Promise.all([
      query<{ is_default: boolean }>('SELECT is_default FROM user_addresses WHERE id = $1', [candidateId]),
      query<{ is_default: boolean }>('SELECT is_default FROM addresses WHERE id = $1', [candidateId]),
    ]);
    expect(uaCheck.rows[0].is_default).toBe(true);
    expect(addrCheck.rows[0].is_default).toBe(true);

    // Restore seeded home address as default and clean up temp candidate
    await request(app)
      .put('/api/users/addresses/addr-rahul-home/default')
      .set('Authorization', `Bearer ${rahulToken}`);
    await request(app)
      .delete(`/api/users/addresses/${candidateId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
  });

  it('3. Admin dashboard, coupons, reviews, and SUPPORT role ticket lifecycle work end-to-end', async () => {
    // Admin analytics, users, audits & coupons
    const [dashRes, usersRes, auditsRes] = await Promise.all([
      request(app).get('/api/admin/analytics').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/users').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/admin/audits').set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(dashRes.status).toBe(200);
    expect(usersRes.status).toBe(200);
    expect(auditsRes.status).toBe(200);

    const promoCode = `PHASE5_${Date.now().toString().slice(-5)}`;
    const createCouponRes = await request(app)
      .post('/api/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: promoCode,
        discountType: 'FLAT',
        discountValue: 40,
        minOrderAmount: 199,
        usageLimit: 10,
      });
    expect(createCouponRes.status).toBe(201);
    const couponId = createCouponRes.body.coupon.id;

    const listCouponsRes = await request(app).get('/api/coupons');
    expect(listCouponsRes.status).toBe(200);
    expect(listCouponsRes.body.coupons.some((c: any) => c.code === promoCode)).toBe(true);

    const toggleCouponRes = await request(app)
      .put(`/api/coupons/${couponId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(toggleCouponRes.status).toBe(200);

    // Review normalized fields check on delivered seeded order (owned by priya@gmail.com)
    const priyaLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'priya@gmail.com', password: 'Password@123' });
    const priyaTok = priyaLogin.body.token;

    const revRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${priyaTok}`)
      .send({
        orderId: 'order-demo-02',
        restaurantRating: 5,
        restaurantReview: 'Great taste and packing',
        deliveryRating: 5,
        deliveryReview: 'Prompt delivery',
      });
    expect(revRes.status).toBe(201);

    const dbRev = await query<{
      user_id: string;
      target_type: string;
      target_id: string;
      restaurant_id: string;
      rating: number;
      comment: string;
    }>(
      'SELECT user_id, target_type, target_id, restaurant_id, rating, comment FROM reviews WHERE order_id = $1',
      ['order-demo-02']
    );
    expect(dbRev.rows[0].user_id).toBe('u-customer-02');
    expect(dbRev.rows[0].target_type).toBe('restaurant');
    expect(dbRev.rows[0].target_id).toBe(dbRev.rows[0].restaurant_id);
    expect(dbRev.rows[0].rating).toBe(5);

    // Support workflow with SUPPORT role + internal note filtering
    const createTicketRes = await request(app)
      .post('/api/support')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        issueType: 'OTHER',
        subject: 'Invoice clarification needed',
        description: 'Please confirm GST breakup on my recent invoice.',
        priority: 'LOW',
      });
    expect(createTicketRes.status).toBe(201);
    const ticketId = createTicketRes.body.ticket.id;

    // Customer blocked from /api/support/admin
    const forbiddenQueue = await request(app)
      .get('/api/support/admin')
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(forbiddenQueue.status).toBe(403);

    // SUPPORT user reads queue, posts internal note + public reply, resolves ticket
    const supportQueue = await request(app)
      .get('/api/support/admin')
      .set('Authorization', `Bearer ${supportToken}`);
    expect(supportQueue.status).toBe(200);
    expect(supportQueue.body.tickets.some((t: any) => t.id === ticketId)).toBe(true);

    await request(app)
      .post(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ message: 'Internal billing verification complete.', isInternal: true });

    const statusUpdate = await request(app)
      .put(`/api/support/admin/${ticketId}`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ status: 'RESOLVED', resolutionNotes: 'GST invoice breakdown confirmed.' });
    expect(statusUpdate.status).toBe(200);

    // Customer does not see internal notes
    const custMessages = await request(app)
      .get(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(custMessages.status).toBe(200);
    expect(custMessages.body.messages.every((m: any) => !m.is_internal)).toBe(true);
    expect(custMessages.body.messages.some((m: any) => m.message.includes('GST invoice breakdown'))).toBe(true);

    // Cleanup temp coupon
    await query('DELETE FROM coupons WHERE id = $1', [couponId]);
  });

  it('4. Location estimator uses Haversine by default and Google Maps Distance Matrix only when key exists', async () => {
    const origin = { latitude: 12.9784, longitude: 77.6408 };
    const dest = { latitude: 12.9352, longitude: 77.6245 };

    const haversineKm = calculateDistanceKm(origin.latitude, origin.longitude, dest.latitude, dest.longitude);
    expect(haversineKm).toBeGreaterThan(4);
    expect(haversineKm).toBeLessThan(7);

    const defaultEst = await getRouteDistanceAndEta(origin, dest, 20);
    expect(defaultEst.source).toBe('haversine');
    expect(defaultEst.distanceKm).toBe(haversineKm);

    const origFetch = global.fetch;
    const origAllowGmaps = process.env.ALLOW_TEST_GMAPS_MOCK;
    const origMapsKey = config.mapsApiKey;

    global.fetch = (async () =>
      new Response(
        JSON.stringify({
          status: 'OK',
          rows: [{ elements: [{ status: 'OK', distance: { value: 6400 }, duration: { value: 960 } }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    try {
      process.env.ALLOW_TEST_GMAPS_MOCK = 'true';
      config.mapsApiKey = 'AIzaSyTestLiveGoogleMapsKey123';

      const gmapsEst = await getRouteDistanceAndEta(origin, dest, 20);
      expect(gmapsEst.source).toBe('google_maps');
      expect(gmapsEst.distanceKm).toBe(6.4);
      expect(gmapsEst.etaMinutes).toBe(36);
    } finally {
      global.fetch = origFetch;
      if (origAllowGmaps === undefined) {
        delete process.env.ALLOW_TEST_GMAPS_MOCK;
      } else {
        process.env.ALLOW_TEST_GMAPS_MOCK = origAllowGmaps;
      }
      config.mapsApiKey = origMapsKey;
    }
  });
});
