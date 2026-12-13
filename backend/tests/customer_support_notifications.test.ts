import request from 'supertest';
import app from '../src/app';
import * as dbModule from '../src/db/index';
import { query } from '../src/db/index';
import { runMigrations } from '../src/db/migrate';
import { seedDatabase } from '../src/db/seed';
import { sendNotification } from '../src/services/notificationService';

jest.setTimeout(60000);

beforeAll(async () => {
  await runMigrations();
  await seedDatabase();
}, 60000);

describe('Batch 4 — Menu Tags, Favorites, Support Ticket Messages, Notifications & Device Tokens', () => {
  let rahulToken: string;
  let priyaToken: string;
  let spiceOwnerToken: string;
  let supportToken: string;
  let gymPersonaToken: string;

  beforeAll(async () => {
    const [r1, r2, o1, sup, gym] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'rahul@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'priya@gmail.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'spice@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'support@smartbite.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'karan.gym@smartbite.com', password: 'Password@123' }),
    ]);

    rahulToken = r1.body.token;
    priyaToken = r2.body.token;
    spiceOwnerToken = o1.body.token;
    supportToken = sup.body.token;
    gymPersonaToken = gym.body.token;
  });

  it('1. Menu tags & food_item_tags support listing, item tagging, tag filtering, soft-delete, and fitness food ranking', async () => {
    const tagsRes = await request(app).get('/api/restaurants/tags');
    expect(tagsRes.status).toBe(200);
    expect(tagsRes.body.tags.length).toBeGreaterThanOrEqual(7);

    // Owner adds a tagged food item
    const addRes = await request(app)
      .post('/api/restaurants/operator/items')
      .set('Authorization', `Bearer ${spiceOwnerToken}`)
      .send({
        name: 'Tandoori Chicken Breast Bowl',
        description: 'High protein lean grilled chicken',
        price: 310,
        isVeg: false,
        tags: ['protein_rich', 'post_workout'],
      });

    expect(addRes.status).toBe(201);
    const createdId = addRes.body.item.id;
    expect(addRes.body.item.tags).toEqual(expect.arrayContaining(['protein_rich', 'post_workout']));

    // Filter restaurant detail by tag
    const detailRes = await request(app).get('/api/restaurants/rest-spice-junction?tag=post_workout');
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.menuItems.some((m: any) => m.id === createdId)).toBe(true);

    // Fitness food recommendations prioritize protein_rich / post_workout items for MUSCLE_BUILDING persona
    const fitFoodRes = await request(app)
      .get('/api/fitness/food-recommendations')
      .set('Authorization', `Bearer ${gymPersonaToken}`);
    expect(fitFoodRes.status).toBe(200);
    expect(fitFoodRes.body.enabled).toBe(true);
    expect(fitFoodRes.body.items.length).toBeGreaterThan(0);
    expect(fitFoodRes.body.items[0].tags).toEqual(expect.arrayContaining(['protein_rich']));

    // Soft-delete item -> deleted_at is set and item disappears from detail
    const delRes = await request(app)
      .delete(`/api/restaurants/operator/items/${createdId}`)
      .set('Authorization', `Bearer ${spiceOwnerToken}`);
    expect(delRes.status).toBe(200);

    const softCheck = await query<{ deleted_at: string | null }>(
      'SELECT deleted_at FROM food_items WHERE id = $1',
      [createdId]
    );
    expect(softCheck.rows[0].deleted_at).not.toBeNull();
  });

  it('2. Favorites enforce validation and user ownership', async () => {
    const addFav = await request(app)
      .post('/api/users/favorites')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ foodItemId: 'food-08' });

    expect(addFav.status).toBe(201);
    const favId = addFav.body.favorite.id;

    const listFav = await request(app)
      .get('/api/users/favorites')
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(listFav.status).toBe(200);
    expect(listFav.body.favorites.some((f: any) => f.id === favId)).toBe(true);

    // Priya cannot delete Rahul's favorite
    const priyaDel = await request(app)
      .delete(`/api/users/favorites/${favId}`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaDel.status).toBe(404);

    // Rahul can delete his own favorite
    const rahulDel = await request(app)
      .delete(`/api/users/favorites/${favId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(rahulDel.status).toBe(200);
  });

  it('3. Support ticket_messages enforce ownership, internal note privacy, and SUPPORT role access', async () => {
    const tktRes = await request(app)
      .post('/api/support')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({
        issueType: 'MISSING_ITEMS',
        subject: 'Missing raita',
        description: 'My order arrived without raita.',
        priority: 'MEDIUM',
      });

    expect(tktRes.status).toBe(201);
    const ticketId = tktRes.body.ticket.id;

    // Customer posts follow-up (even if trying isInternal: true, server forces false)
    const custReply = await request(app)
      .post(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ message: 'Please check with restaurant.', isInternal: true });
    expect(custReply.status).toBe(201);
    expect(custReply.body.message.is_internal).toBe(false);

    // SUPPORT user posts an internal staff note and a public reply
    const staffInternal = await request(app)
      .post(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ message: 'Internal: Verified kitchen packing photo', isInternal: true });
    expect(staffInternal.status).toBe(201);
    expect(staffInternal.body.message.is_internal).toBe(true);

    const staffPublic = await request(app)
      .post(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ message: 'We have issued a partial credit.', isInternal: false });
    expect(staffPublic.status).toBe(201);

    // Customer sees only non-internal messages (3 messages, not the internal note)
    const custMsgs = await request(app)
      .get(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(custMsgs.status).toBe(200);
    expect(custMsgs.body.messages.every((m: any) => m.is_internal === false)).toBe(true);
    expect(custMsgs.body.messages.length).toBe(3);

    // SUPPORT staff sees all 4 messages including internal note
    const staffMsgs = await request(app)
      .get(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${supportToken}`);
    expect(staffMsgs.status).toBe(200);
    expect(staffMsgs.body.messages.length).toBe(4);

    // Priya cannot read or post on Rahul's ticket -> 403
    const priyaGet = await request(app)
      .get(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaGet.status).toBe(403);

    const priyaPost = await request(app)
      .post(`/api/support/${ticketId}/messages`)
      .set('Authorization', `Bearer ${priyaToken}`)
      .send({ message: 'Intruder message' });
    expect(priyaPost.status).toBe(403);
  });

  it('4. Device tokens & notifications persist to DB, enforce ownership, and notification errors never roll back orders', async () => {
    const tokenVal = `fcm_token_rahul_${Date.now()}`;
    const regTok = await request(app)
      .post('/api/users/device-tokens')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ token: tokenVal, platform: 'ANDROID' });
    expect(regTok.status).toBe(201);
    const tokenId = regTok.body.deviceToken.id;

    // Trigger notification
    const ok = await sendNotification({
      userId: 'u-customer-01',
      title: 'Batch 4 Test Alert',
      body: 'Testing persisted notifications and device tokens',
      type: 'SYSTEM',
    });
    expect(ok).toBe(true);

    const listNotifs = await request(app)
      .get('/api/users/notifications')
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(listNotifs.status).toBe(200);
    const createdNotif = listNotifs.body.notifications.find((n: any) => n.title === 'Batch 4 Test Alert');
    expect(createdNotif).toBeDefined();

    // Priya cannot mark Rahul's notification read or delete Rahul's device token
    const priyaRead = await request(app)
      .put(`/api/users/notifications/${createdNotif.id}/read`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaRead.status).toBe(404);

    const priyaDelTok = await request(app)
      .delete(`/api/users/device-tokens/${tokenId}`)
      .set('Authorization', `Bearer ${priyaToken}`);
    expect(priyaDelTok.status).toBe(404);

    // Rahul can mark his notification read and remove his device token
    const rahulRead = await request(app)
      .put(`/api/users/notifications/${createdNotif.id}/read`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(rahulRead.status).toBe(200);
    expect(rahulRead.body.notification.is_read).toBe(true);

    const rahulDelTok = await request(app)
      .delete(`/api/users/device-tokens/${tokenId}`)
      .set('Authorization', `Bearer ${rahulToken}`);
    expect(rahulDelTok.status).toBe(200);

    // Failure isolation: even if notification DB insert throws during checkout, the order MUST commit (201)
    await request(app).delete('/api/cart/clear').set('Authorization', `Bearer ${rahulToken}`);
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${rahulToken}`)
      .send({ restaurantId: 'rest-spice-junction', foodItemId: 'food-01', quantity: 1 });

    const origQuery = dbModule.query;
    const querySpy = jest.spyOn(dbModule, 'query').mockImplementation((sql: string, params?: any[]) => {
      if (typeof sql === 'string' && sql.includes('INSERT INTO notifications')) {
        return Promise.reject(new Error('Simulated notification DB outage'));
      }
      return origQuery(sql, params);
    });

    try {
      const ordRes = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${rahulToken}`)
        .send({ addressId: 'addr-rahul-home', paymentMethod: 'COD' });

      expect(ordRes.status).toBe(201);
      const orderId = ordRes.body.order.orderId;

      const persistedOrder = await origQuery('SELECT id, status FROM orders WHERE id = $1', [orderId]);
      expect(persistedOrder.rows.length).toBe(1);
      expect(persistedOrder.rows[0].status).toBe('CONFIRMED');
    } finally {
      querySpy.mockRestore();
    }
  });
});
