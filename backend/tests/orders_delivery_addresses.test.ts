import request from 'supertest';
import app from '../src/app';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';

jest.setTimeout(60000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 60000);

describe('Batch 3 — Order Status History, Delivery Partners & Addresses', () => {
  let rahulToken: string;
  let priyaToken: string;
  let spiceOwnerToken: string;
  let dosaOwnerToken: string;
  let partner1Token: string;
  let partner2Token: string;
  let adminToken: string;

  beforeAll(async () => {
    const [r1, r2, o1, o3, d1, d2, adm] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'priya@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'spice@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'dosa@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'rajesh@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'amit@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin@smartbite.com', password: 'Admin@123' }),
    ]);

    rahulToken = r1.body.token;
    priyaToken = r2.body.token;
    spiceOwnerToken = o1.body.token;
    dosaOwnerToken = o3.body.token;
    partner1Token = d1.body.token;
    partner2Token = d2.body.token;
    adminToken = adm.body.token;
  });

  it('1. Addresses sync both user_addresses & addresses and enforce user ownership', async () => {
    const createRes = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        label: 'Gym',
        addressLine1: '100 Feet Road, Indiranagar',
        locality: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
        latitude: 12.975,
        longitude: 77.641,
        isDefault: false,
      });

    expect(createRes.status).toBe(201);
    const addrId = createRes.body.address.id;
    expect(createRes.body.address.address_line1).toBe('100 Feet Road, Indiranagar');
    expect(createRes.body.address.address_line).toBe('100 Feet Road, Indiranagar');
    expect(createRes.body.address.pincode).toBe('560038');

    const normCheck = await query<{ address_line: string; locality: string; pincode: string }>(
      `SELECT address_line, locality, pincode FROM addresses WHERE id = $1 AND user_id = 'u-customer-01'`,
      [addrId]
    );
    expect(normCheck.rows.length).toBe(1);
    expect(normCheck.rows[0].locality).toBe('Indiranagar');

    // Priya cannot update or delete Rahul's address
    const priyaUpdate = await request(app)
      .put(`/api/users/addresses/${addrId}`)
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({
        label: 'Hijacked',
        addressLine1: 'Bad Street',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        latitude: 12.97,
        longitude: 77.64,
      });
    expect(priyaUpdate.status).toBe(404);

    const priyaDelete = await request(app)
      .delete(`/api/users/addresses/${addrId}`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaDelete.status).toBe(404);

    // Owner Rahul updates then deletes
    const rahulUpdate = await request(app)
      .put(`/api/users/addresses/${addrId}`)
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        label: 'Gym Updated',
        addressLine: '80 Feet Road, Indiranagar',
        locality: 'HAL 2nd Stage',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560008',
        latitude: 12.972,
        longitude: 77.643,
      });
    expect(rahulUpdate.status).toBe(200);
    expect(rahulUpdate.body.address.postal_code).toBe('560008');

    const rahulDelete = await request(app)
      .delete(`/api/users/addresses/${addrId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(rahulDelete.status).toBe(200);
  });

  it('2. Order lifecycle writes order_status_history atomically and enforces single-partner acceptance', async () => {
    // Clear any lingering active assignments from earlier runs on u-delivery-01 and create a fresh verified partner 3
    const partner3Email = `rider.race.${Date.now()}@smartbite.com`;
    const regP3 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Race Rider 3',
        email: partner3Email,
        phone: `+9198000${Math.floor(10000 + Math.random() * 89999)}`,
        password: 'Password@123',
        role: 'DELIVERY_PARTNER',
      });
    expect(regP3.status).toBe(201);
    const partner3Id = regP3.body.user.id;
    const partner3Token = regP3.body.token;

    // Unverified partner3 must be rejected
    const unverifiedFeed = await request(app)
      .get('/api/delivery/feed')
      .set('Authorization', `Bearer ${partner3Token}`);
    expect(unverifiedFeed.status).toBe(403);

    // Verify partner3 via admin (writes users + delivery_partners)
    const verifyRes = await request(app)
      .put(`/api/admin/partners/${partner3Id}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isVerified: true, reason: 'Verified for concurrency test' });
    expect(verifyRes.status).toBe(200);

    // Also create a second clean verified rider 4 so neither has active assignments
    const regP4 = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Race Rider 4',
        email: `rider4.${Date.now()}@smartbite.com`,
        phone: `+9198111${Math.floor(10000 + Math.random() * 89999)}`,
        password: 'Password@123',
        role: 'DELIVERY_PARTNER',
      });
    const partner4Id = regP4.body.user.id;
    const partner4Token = regP4.body.token;
    await request(app)
      .put(`/api/admin/partners/${partner4Id}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isVerified: true, reason: 'Verified for concurrency test' });

    // Partner 3 updates delivery_partners profile
    const profRes = await request(app)
      .put('/api/delivery/profile')
      .set('Authorization', `Bearer ${partner3Token}`)
      .send({ vehicleType: 'EV', serviceArea: 'Indiranagar', isAvailable: true });
    expect(profRes.status).toBe(200);
    expect(profRes.body.profile.vehicle_type).toBe('EV');

    // Place a COD order (starts in CONFIRMED)
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD' });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.order.orderId;

    // Restaurant progresses order: CONFIRMED -> PREPARING -> READY_FOR_PICKUP
    const prepRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'PREPARING' });
    expect(prepRes.status).toBe(200);

    const readyRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({ status: 'READY_FOR_PICKUP' });
    expect(readyRes.status).toBe(200);

    // Fetch assignmentId
    const daRow = await query<{ id: string }>(`SELECT id FROM delivery_assignments WHERE order_id = $1`, [orderId]);
    const assignmentId = daRow.rows[0].id;

    // Two verified partners race concurrently to accept the exact same assignment
    const [accA, accB] = await Promise.all([
      request(app)
        .post(`/api/delivery/accept/${assignmentId}`)
        .set('Authorization', `Bearer ${partner3Token}`),
      request(app)
        .post(`/api/delivery/accept/${assignmentId}`)
        .set('Authorization', `Bearer ${partner4Token}`),
    ]);

    const acceptStatuses = [accA.status, accB.status].sort();
    expect(acceptStatuses).toEqual([200, 409]);

    const winnerToken = accA.status === 200 ? partner3Token : partner4Token;
    const winnerId = accA.status === 200 ? partner3Id : partner4Id;

    // Delivery partner progresses: READY_FOR_PICKUP -> PICKED_UP -> OUT_FOR_DELIVERY -> DELIVERED
    for (const nextStatus of ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      const stepRes = await request(app)
        .put(`/api/delivery/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({ status: nextStatus });
      expect(stepRes.status).toBe(200);
    }

    // Verify order_status_history recorded every transition
    const detailRes = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.order.delivery_partner_id).toBe(winnerId);
    const transitions = detailRes.body.order.status_history.map((h: any) => h.to_status);
    expect(transitions).toEqual([
      'CONFIRMED',
      'PREPARING',
      'READY_FOR_PICKUP',
      'PICKED_UP',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // Ownership checks: Priya and unrelated Dosa House owner cannot view Rahul's order
    const priyaView = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaView.status).toBe(403);

    const dosaView = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', `Bearer ${dosaOwnerToken}`);
    expect(dosaView.status).toBe(403);

    // Keep partner1/partner2 refs used cleanly
    expect(partner1Token).toBeDefined();
    expect(partner2Token).toBeDefined();
  });
});
