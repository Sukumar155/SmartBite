import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query, transaction } from '../../db/index.js';

const reviewSchema = z.object({
  orderId: z.string(),
  restaurantRating: z.number().int().min(1).max(5),
  restaurantReview: z.string().optional(),
  deliveryRating: z.number().int().min(1).max(5).optional(),
  deliveryReview: z.string().optional(),
});

export async function createReview(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = req.user!.id;
    const { orderId, restaurantRating, restaurantReview, deliveryRating, deliveryReview } =
      reviewSchema.parse(req.body);

    const orderRes = await query('SELECT * FROM orders WHERE id = $1 AND customer_id = $2', [
      orderId,
      userId,
    ]);

    if (orderRes.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Order not found' });
      return;
    }

    const order = orderRes.rows[0];
    if (order.status !== 'DELIVERED') {
      res.status(400).json({ success: false, message: 'You can only rate delivered orders.' });
      return;
    }

    const reviewId = 'rev-' + uuidv4().substring(0, 8);
    const dimensionRatings = JSON.stringify({
      restaurantRating,
      deliveryRating: deliveryRating ?? null,
    });

    await transaction(async (client) => {
      await client.query(
        `INSERT INTO reviews (
          id, order_id, customer_id, user_id, restaurant_id, delivery_partner_id,
          target_type, target_id, rating, dimension_ratings, comment, moderation_state,
          restaurant_rating, restaurant_review, delivery_rating, delivery_review,
          created_at, updated_at
        ) VALUES ($1, $2, $3, $3, $4, $5, 'restaurant', $4, $6, $10::jsonb, $7, 'APPROVED', $6, $7, $8, $9, NOW(), NOW())
        ON CONFLICT (order_id) DO UPDATE
        SET user_id = EXCLUDED.user_id,
            target_type = 'restaurant',
            target_id = EXCLUDED.target_id,
            rating = EXCLUDED.rating,
            dimension_ratings = EXCLUDED.dimension_ratings,
            comment = EXCLUDED.comment,
            restaurant_rating = EXCLUDED.restaurant_rating,
            restaurant_review = EXCLUDED.restaurant_review,
            delivery_rating = EXCLUDED.delivery_rating,
            delivery_review = EXCLUDED.delivery_review,
            updated_at = NOW()`,
        [
          reviewId,
          orderId,
          userId,
          order.restaurant_id,
          order.delivery_partner_id,
          restaurantRating,
          restaurantReview || null,
          deliveryRating || null,
          deliveryReview || null,
          dimensionRatings,
        ]
      );

      // Recalculate restaurant avg rating
      const avgRes = await client.query(
        `SELECT AVG(restaurant_rating) as avg_r, COUNT(*) as count_r
         FROM reviews
         WHERE restaurant_id = $1`,
        [order.restaurant_id]
      );

      if (avgRes.rows.length > 0) {
        const newAvg = Number(Number(avgRes.rows[0].avg_r || 4.5).toFixed(2));
        const newCount = parseInt(avgRes.rows[0].count_r || '0', 10);
        await client.query(
          `UPDATE restaurants SET avg_rating = $1, rating_count = $2 WHERE id = $3`,
          [newAvg, newCount, order.restaurant_id]
        );
      }
    });

    res.status(201).json({ success: true, message: 'Thank you for your feedback!' });
  } catch (err) {
    next(err);
  }
}

export async function getRestaurantReviews(req: Request, res: Response, next: NextFunction) {
  try {
    const { restaurantId } = req.params;
    const reviewsRes = await query(
      `SELECT r.*, u.name as customer_name
       FROM reviews r
       JOIN users u ON u.id = r.customer_id
       WHERE r.restaurant_id = $1
       ORDER BY r.created_at DESC`,
      [restaurantId]
    );

    res.json({ success: true, reviews: reviewsRes.rows });
  } catch (err) {
    next(err);
  }
}
