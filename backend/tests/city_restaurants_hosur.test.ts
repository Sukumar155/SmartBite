import crypto from 'crypto';
import request from 'supertest';
import app from '../src/app';
import { config } from '../src/config/env';
import {
  INDIAN_LOCATIONS,
  resolveIndianLocationCoordinates,
} from '../src/data/indianLocations';
import { query, transaction } from '../src/db/index';
import { repairSavedAddressCoordinates, runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';

jest.setTimeout(60000);

function signPayment(gatewayOrderId: string, gatewayPaymentId: string): string {
  return crypto
    .createHmac('sha256', config.razorpay.keySecret)
    .update(`${gatewayOrderId}|${gatewayPaymentId}`)
    .digest('hex');
}

describe('Multi-City Discovery, Searchable Address Resolution & End-to-End Hosur Order Flow', () => {
  let rahulToken: string;

  beforeAll(async () => {
    await runMigrations();
    await seedDatabase();

    const rahulRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });
    rahulToken = rahulRes.body.token;
  });

  it('1. Location dataset contains all 36 Indian states/UTs, 38 TN districts + major towns, and Karnataka/Bengaluru', () => {
    expect(INDIAN_LOCATIONS.length).toBe(36);

    const tn = INDIAN_LOCATIONS.find((s) => s.state === 'Tamil Nadu');
    expect(tn).toBeDefined();

    const tnCities = new Set(tn!.cities.map((c) => c.name));
    for (const required of [
      'Hosur',
      'Chennai',
      'Coimbatore',
      'Madurai',
      'Salem',
      'Trichy',
      'Ariyalur',
      'Chengalpattu',
      'Cuddalore',
      'Dharmapuri',
      'Dindigul',
      'Erode',
      'Kallakurichi',
      'Kanchipuram',
      'Kanyakumari',
      'Karur',
      'Krishnagiri',
      'Mayiladuthurai',
      'Nagapattinam',
      'Namakkal',
      'Nilgiris',
      'Perambalur',
      'Pudukkottai',
      'Ramanathapuram',
      'Ranipet',
      'Sivaganga',
      'Tenkasi',
      'Thanjavur',
      'Theni',
      'Thoothukudi',
      'Tiruchirappalli',
      'Tirunelveli',
      'Tirupathur',
      'Tiruppur',
      'Tiruvallur',
      'Tiruvannamalai',
      'Tiruvarur',
      'Vellore',
      'Viluppuram',
      'Virudhunagar',
    ]) {
      expect(tnCities.has(required)).toBe(true);
    }

    const ka = INDIAN_LOCATIONS.find((s) => s.state === 'Karnataka');
    expect(ka).toBeDefined();
    expect(ka!.cities.some((c) => c.name === 'Bengaluru')).toBe(true);
  });

  it('2. Server resolves coordinates from state & city, recalculates on change, and ignores spoofed client coords in production', async () => {
    // Create address WITHOUT passing latitude or longitude
    const createRes = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        label: 'Hosur Visit',
        addressLine1: '15 Bagalur Road',
        locality: 'MGR Nagar',
        state: 'Tamil Nadu',
        city: 'Hosur',
        postalCode: '635109',
        isDefault: false,
      });

    expect(createRes.status).toBe(201);
    const addrId = createRes.body.address.id;
    const hosurExpected = resolveIndianLocationCoordinates('Tamil Nadu', 'Hosur')!;
    expect(Number(createRes.body.address.latitude)).toBeCloseTo(hosurExpected.latitude, 4);
    expect(Number(createRes.body.address.longitude)).toBeCloseTo(hosurExpected.longitude, 4);

    // Update city from Hosur -> Madurai even while passing stale Hosur coords -> must recalculate to Madurai!
    const updateRes = await request(app)
      .put(`/api/users/addresses/${addrId}`)
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        label: 'Madurai Stay',
        addressLine1: '20 West Tower Street',
        locality: 'Simmakkal',
        state: 'Tamil Nadu',
        city: 'Madurai',
        postalCode: '625001',
        latitude: hosurExpected.latitude,
        longitude: hosurExpected.longitude,
        isDefault: false,
      });

    expect(updateRes.status).toBe(200);
    const maduraiExpected = resolveIndianLocationCoordinates('Tamil Nadu', 'Madurai')!;
    expect(Number(updateRes.body.address.latitude)).toBeCloseTo(maduraiExpected.latitude, 4);
    expect(Number(updateRes.body.address.longitude)).toBeCloseTo(maduraiExpected.longitude, 4);

    // In production, spoofed browser coords on a valid city are ignored in favor of server lookup
    const origEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const prodCreateRes = await request(app)
        .post('/api/users/addresses')
        .set('Authorization', `Bearer ${rahulToken}`)
        .send({
          label: 'Chennai Office',
          addressLine1: '10 Anna Salai',
          state: 'Tamil Nadu',
          city: 'Chennai',
          postalCode: '600002',
          latitude: 28.6139, // Spoofed Delhi coords
          longitude: 77.209,
          isDefault: false,
        });

      expect(prodCreateRes.status).toBe(201);
      const chennaiExpected = resolveIndianLocationCoordinates('Tamil Nadu', 'Chennai')!;
      expect(Number(prodCreateRes.body.address.latitude)).toBeCloseTo(chennaiExpected.latitude, 4);
      expect(Number(prodCreateRes.body.address.longitude)).toBeCloseTo(chennaiExpected.longitude, 4);

      await request(app)
        .delete(`/api/users/addresses/${prodCreateRes.body.address.id}`)
        .set('Authorization', `Bearer ${rahulToken}`);
    } finally {
      process.env.NODE_ENV = origEnv;
    }

    await request(app)
      .delete(`/api/users/addresses/${addrId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
  });

  it('3. Repair utility fixes only missing or clearly wrong coordinates without overwriting valid ones', async () => {
    const validId = `addr-valid-${Date.now()}`;
    const wrongId = `addr-wrong-${Date.now()}`;

    await query(
      `INSERT INTO user_addresses (id, user_id, label, address_line1, city, state, postal_code, latitude, longitude, is_default)
       VALUES
         ($1, 'u-customer-02', 'Valid Local', '10 Bellandur', 'Bengaluru', 'Karnataka', '560103', 12.9279, 77.6836, false),
         ($2, 'u-customer-02', 'Wrong Coords', '5 Five Roads', 'Salem', 'TamilNadu', '636004', 12.9784, 77.6408, false)`,
      [validId, wrongId]
    );
    await query(
      `INSERT INTO addresses (id, user_id, label, address_line, city, state, pincode, latitude, longitude, is_default)
       VALUES
         ($1, 'u-customer-02', 'Valid Local', '10 Bellandur', 'Bengaluru', 'Karnataka', '560103', 12.9279, 77.6836, false),
         ($2, 'u-customer-02', 'Wrong Coords', '5 Five Roads', 'Salem', 'TamilNadu', '636004', 12.9784, 77.6408, false)`,
      [validId, wrongId]
    );

    const report = await transaction((client) => repairSavedAddressCoordinates(client));
    expect(report.repairedAddressIds).toContain(wrongId);
    expect(report.repairedAddressIds).not.toContain(validId);

    const [validCheck, wrongCheck] = await Promise.all([
      query<{ latitude: number; longitude: number }>(
        'SELECT latitude, longitude FROM user_addresses WHERE id = $1',
        [validId]
      ),
      query<{ latitude: number; longitude: number; state: string }>(
        'SELECT latitude, longitude, state FROM user_addresses WHERE id = $1',
        [wrongId]
      ),
    ]);

    expect(Number(validCheck.rows[0].latitude)).toBeCloseTo(12.9279, 4);
    expect(Number(validCheck.rows[0].longitude)).toBeCloseTo(77.6836, 4);

    const salemCoords = resolveIndianLocationCoordinates('Tamil Nadu', 'Salem')!;
    expect(wrongCheck.rows[0].state).toBe('Tamil Nadu');
    expect(Number(wrongCheck.rows[0].latitude)).toBeCloseTo(salemCoords.latitude, 4);
    expect(Number(wrongCheck.rows[0].longitude)).toBeCloseTo(salemCoords.longitude, 4);

    await query('DELETE FROM addresses WHERE id IN ($1, $2)', [validId, wrongId]);
    await query('DELETE FROM user_addresses WHERE id IN ($1, $2)', [validId, wrongId]);
  });

  it('4. Seeded 6 cities each have >= 5 restaurants and discovery filters strictly by city & serviceability', async () => {
    for (const city of ['Hosur', 'Chennai', 'Coimbatore', 'Madurai', 'Salem', 'Trichy']) {
      const coords = resolveIndianLocationCoordinates('Tamil Nadu', city)!;
      const res = await request(app).get(
        `/api/restaurants/discover?city=${encodeURIComponent(city)}&lat=${coords.latitude}&lng=${coords.longitude}`
      );
      expect(res.status).toBe(200);
      expect(res.body.restaurants.length).toBeGreaterThanOrEqual(5);
      expect(res.body.restaurants.every((r: any) => r.city === city && r.isWithinRadius)).toBe(true);
    }

    // Unserved city returns 0 restaurants cleanly
    const kanyaCoords = resolveIndianLocationCoordinates('Tamil Nadu', 'Kanyakumari')!;
    const emptyRes = await request(app).get(
      `/api/restaurants/discover?city=Kanyakumari&lat=${kanyaCoords.latitude}&lng=${kanyaCoords.longitude}`
    );
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.restaurants.length).toBe(0);
  });

  it('5. Full order flow in Hosur: new user signup, Hosur address, COD + UPI orders, restaurant accepts, delivery completes', async () => {
    // 1. Register new user
    const ts = Date.now();
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Divya Hosur',
        email: `divya.hosur.${ts}@smartbite.com`,
        phone: `+91987${String(ts).slice(-7)}`,
        password: 'Password@123',
        role: 'CUSTOMER',
      });
    expect(regRes.status).toBe(201);
    const customerToken = regRes.body.token;
    const customerId = regRes.body.user.id;

    // Clear any lingering active deliveries on demo partner so Rajesh can accept the Hosur delivery
    await query(
      `UPDATE orders SET status = 'DELIVERED', order_status = 'DELIVERED'
       WHERE delivery_partner_id = 'u-delivery-01' AND status NOT IN ('DELIVERED', 'CANCELLED', 'FAILED', 'REFUNDED')`
    );
    await query(
      `UPDATE delivery_assignments SET status = 'COMPLETED'
       WHERE delivery_partner_id = 'u-delivery-01' AND status = 'ACCEPTED'`
    );

    // 2. Add Hosur address without lat/lng
    const addrRes = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        label: 'Home',
        addressLine1: '45 SIPCOT Housing Colony',
        landmark: 'Near Bagalur Road',
        state: 'Tamil Nadu',
        city: 'Hosur',
        postalCode: '635109',
        isDefault: true,
      });
    expect(addrRes.status).toBe(201);
    const hosurAddrId = addrRes.body.address.id;

    // Verify cart pre-payment check detects mismatch if an out-of-city Bengaluru restaurant is in cart
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });
    const badCartRes = await request(app)
      .get(`/api/cart?addressId=${hosurAddrId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(badCartRes.status).toBe(200);
    expect(badCartRes.body.deliveryCheck.isDeliverable).toBe(false);

    const outOfRadiusOrder = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ addressId: hosurAddrId, paymentMethod: 'COD' });
    expect(outOfRadiusOrder.status).toBe(400);

    // 3. Clear cart & discover Hosur restaurants
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${customerToken}`);

    const hosurCoords = resolveIndianLocationCoordinates('Tamil Nadu', 'Hosur')!;
    const discoverRes = await request(app).get(
      `/api/restaurants/discover?city=Hosur&lat=${hosurCoords.latitude}&lng=${hosurCoords.longitude}`
    );
    expect(discoverRes.status).toBe(200);
    const hosurRest = discoverRes.body.restaurants.find((r: any) => r.id === 'rest-hosur-01');
    expect(hosurRest).toBeDefined();

    // Add Hosur food & check deliverability = true
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ restaurantId: 'rest-hosur-01', foodItemId: 'food-hosur-01', quantity: 2 });

    const goodCartRes = await request(app)
      .get(`/api/cart?addressId=${hosurAddrId}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(goodCartRes.status).toBe(200);
    expect(goodCartRes.body.deliveryCheck.isDeliverable).toBe(true);

    // 4a. Place a mock UPI order and verify it
    const upiOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ addressId: hosurAddrId, paymentMethod: 'UPI' });
    expect(upiOrderRes.status).toBe(201);
    const gwOrderId = upiOrderRes.body.payment.gatewayOrderId;
    const gwPayId = `pay_hosur_${ts}`;
    const verifyRes = await request(app)
      .post('/api/payments/verify')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        gatewayOrderId: gwOrderId,
        gatewayPaymentId: gwPayId,
        gatewaySignature: signPayment(gwOrderId, gwPayId),
      });
    expect(verifyRes.status).toBe(200);

    // 4b. Place a COD order in Hosur and drive the full kitchen -> delivery -> DELIVERED lifecycle
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ restaurantId: 'rest-hosur-01', foodItemId: 'food-hosur-02', quantity: 1 });

    const codOrderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ addressId: hosurAddrId, paymentMethod: 'COD' });
    expect(codOrderRes.status).toBe(201);
    const orderId = codOrderRes.body.order.orderId;
    expect(codOrderRes.body.order.status).toBe('CONFIRMED');

    // 5. Hosur restaurant owner accepts & prepares order
    const ownerLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner.hosur@smartbite.com', password: 'Password@123' });
    expect(ownerLogin.status).toBe(200);
    const hosurOwnerToken = ownerLogin.body.token;

    const ownerQueue = await request(app)
      .get('/api/restaurants/operator/orders')
      .set('Authorization', `Bearer ${hosurOwnerToken}`);
    expect(ownerQueue.status).toBe(200);
    expect(ownerQueue.body.orders.some((o: any) => o.id === orderId)).toBe(true);

    const prepRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${hosurOwnerToken}`)
      .send({ status: 'PREPARING' });
    expect(prepRes.status).toBe(200);

    const readyRes = await request(app)
      .put(`/api/restaurants/operator/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${hosurOwnerToken}`)
      .send({ status: 'READY_FOR_PICKUP' });
    expect(readyRes.status).toBe(200);

    // 6. Delivery partner sees & completes Hosur order
    const riderLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rajesh@smartbite.com', password: 'Password@123' });
    expect(riderLogin.status).toBe(200);
    const riderToken = riderLogin.body.token;

    const feedRes = await request(app)
      .get('/api/delivery/feed')
      .set('Authorization', `Bearer ${riderToken}`);
    expect(feedRes.status).toBe(200);
    const assignment = feedRes.body.feed.find((f: any) => f.order_id === orderId);
    expect(assignment).toBeDefined();
    expect(assignment.customer_city).toBe('Hosur');

    const acceptRes = await request(app)
      .post(`/api/delivery/accept/${assignment.assignment_id}`)
      .set('Authorization', `Bearer ${riderToken}`);
    expect(acceptRes.status).toBe(200);

    for (const nextStatus of ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      const updRes = await request(app)
        .put(`/api/delivery/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${riderToken}`)
        .send({ status: nextStatus });
      expect(updRes.status).toBe(200);
    }

    const finalOrderRes = await query<{ status: string; payment_status: string }>(
      'SELECT status, payment_status FROM orders WHERE id = $1',
      [orderId]
    );
    expect(finalOrderRes.rows[0].status).toBe('DELIVERED');
    expect(finalOrderRes.rows[0].payment_status).toBe('PAID');

    const finalDaRes = await query<{ status: string }>(
      'SELECT status FROM delivery_assignments WHERE id = $1',
      [assignment.assignment_id]
    );
    expect(finalDaRes.rows[0].status).toBe('COMPLETED');
    expect(customerId).toBeDefined();
  });
});
