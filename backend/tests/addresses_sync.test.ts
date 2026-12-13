import request from 'supertest';
import app from '../src/app';
import { query, transaction } from '../src/db';
import { backfillAddresses, runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';

jest.setTimeout(30000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 30000);

async function assertUserAddressesAndAddressesMatch(userId: string) {
  const uaRes = await query<any>(
    `SELECT id, user_id, label, address_line1, locality, city, state, postal_code, latitude, longitude, is_default
     FROM user_addresses
     WHERE user_id = $1
     ORDER BY id ASC`,
    [userId]
  );

  const addrRes = await query<any>(
    `SELECT id, user_id, label, address_line, locality, city, state, pincode, latitude, longitude, is_default
     FROM addresses
     WHERE user_id = $1
     ORDER BY id ASC`,
    [userId]
  );

  expect(addrRes.rows.length).toBe(uaRes.rows.length);

  for (let i = 0; i < uaRes.rows.length; i++) {
    const ua = uaRes.rows[i];
    const addr = addrRes.rows[i];
    expect(addr.id).toBe(ua.id);
    expect(addr.user_id).toBe(ua.user_id);
    expect(addr.label).toBe(ua.label);
    expect(addr.address_line).toBe(ua.address_line1);
    expect(addr.locality).toBe(ua.locality);
    expect(addr.city).toBe(ua.city);
    expect(addr.state).toBe(ua.state);
    expect(addr.pincode).toBe(ua.postal_code);
    expect(Number(addr.latitude)).toBeCloseTo(Number(ua.latitude), 6);
    expect(Number(addr.longitude)).toBeCloseTo(Number(ua.longitude), 6);
    expect(Boolean(addr.is_default)).toBe(Boolean(ua.is_default));
  }
}

describe('Dual Address Table Sync & Repeatable Backfill', () => {
  it('1. Repeatable backfillAddresses syncs legacy user_addresses and addresses rows idempotently', async () => {
    const legacyId1 = 'addr-legacy-ua-only';
    const legacyId2 = 'addr-legacy-addr-only';

    // Clean up in case of prior run
    await query('DELETE FROM addresses WHERE id IN ($1, $2)', [legacyId1, legacyId2]);
    await query('DELETE FROM user_addresses WHERE id IN ($1, $2)', [legacyId1, legacyId2]);

    await query(
      `INSERT INTO user_addresses (id, user_id, label, address_line1, landmark, city, state, postal_code, latitude, longitude, is_default)
       VALUES ($1, 'u-customer-02', 'Work', '42 Legacy St', 'Central Mall', 'Bengaluru', 'Karnataka', '560001', 12.9716, 77.5946, false)`,
      [legacyId1]
    );

    await query(
      `INSERT INTO addresses (id, user_id, label, address_line, locality, city, state, pincode, latitude, longitude, is_default)
       VALUES ($1, 'u-customer-02', 'Gym', '99 Iron Ave', 'Koramangala', 'Bengaluru', 'Karnataka', '560034', 12.9352, 77.6245, false)`,
      [legacyId2]
    );

    // Run backfill twice to confirm idempotency & no duplicates
    await transaction((client) => backfillAddresses(client));
    await transaction((client) => backfillAddresses(client));

    await assertUserAddressesAndAddressesMatch('u-customer-02');

    // Clean up test rows
    await query('DELETE FROM addresses WHERE id IN ($1, $2)', [legacyId1, legacyId2]);
    await query('DELETE FROM user_addresses WHERE id IN ($1, $2)', [legacyId1, legacyId2]);
  });

  it('2. Create, update, set-default, and delete keep user_addresses and addresses identical in one transaction', async () => {
    const custLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul@gmail.com', password: 'Password@123' });
    const customerToken = custLogin.body.token;

    const otherLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'priya@gmail.com', password: 'Password@123' });
    const otherToken = otherLogin.body.token;

    // Initial seeded state also matches
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    // Create address A (isDefault: true)
    const createA = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        label: 'Home Sync',
        addressLine1: '101 Residency Rd',
        landmark: 'MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560025',
        latitude: 12.9718,
        longitude: 77.6095,
        isDefault: true,
      });
    expect(createA.status).toBe(201);
    const idA = createA.body.address.id;
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    // Create address B (isDefault: false)
    const createB = await request(app)
      .post('/api/users/addresses')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        label: 'Office Sync',
        addressLine1: '202 Tech Park',
        locality: 'Whitefield',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560066',
        latitude: 12.9698,
        longitude: 77.7499,
        isDefault: false,
      });
    expect(createB.status).toBe(201);
    const idB = createB.body.address.id;
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    // Update address B (stays non-default here)
    const updateB = await request(app)
      .put(`/api/users/addresses/${idB}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        label: 'Office Sync Updated',
        addressLine1: '205 Tech Park Tower 2',
        locality: 'ITPL',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560066',
        latitude: 12.985,
        longitude: 77.736,
        isDefault: false,
      });
    expect(updateB.status).toBe(200);
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    // Set default to B via dedicated endpoint (PATCH)
    const setDefaultB = await request(app)
      .patch(`/api/users/addresses/${idB}/default`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(setDefaultB.status).toBe(200);
    expect(setDefaultB.body.address.is_default).toBe(true);
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    const checkDefaults = await query<{ id: string; is_default: boolean }>(
      `SELECT id, is_default FROM addresses WHERE user_id = 'u-customer-01' AND id IN ($1, $2)`,
      [idA, idB]
    );
    const byId = Object.fromEntries(checkDefaults.rows.map((r) => [r.id, r.is_default]));
    expect(byId[idA]).toBe(false);
    expect(byId[idB]).toBe(true);

    // Other user cannot set-default or delete u-customer-01's address
    const forbiddenDefault = await request(app)
      .put(`/api/users/addresses/${idA}/default`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbiddenDefault.status).toBe(404);
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    // Delete both created addresses -> deletes from BOTH tables
    const delA = await request(app)
      .delete(`/api/users/addresses/${idA}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(delA.status).toBe(200);
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    const delB = await request(app)
      .delete(`/api/users/addresses/${idB}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(delB.status).toBe(200);
    await assertUserAddressesAndAddressesMatch('u-customer-01');

    const remainingB = await query('SELECT id FROM addresses WHERE id = $1', [idB]);
    expect(remainingB.rows.length).toBe(0);
  });
});
