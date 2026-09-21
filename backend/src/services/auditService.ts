import { query } from '../db/index.js';

export interface AuditEventInput {
  actorId: string;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  reason?: string;
  metadata?: Record<string, any>;
}

export async function logAuditEvent(event: AuditEventInput): Promise<void> {
  const id = 'ae-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6);
  try {
    await query(
      `INSERT INTO audit_events (id, actor_id, actor_role, action, entity, entity_id, reason, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        event.actorId,
        event.actorRole,
        event.action,
        event.entity,
        event.entityId,
        event.reason || null,
        JSON.stringify(event.metadata || {}),
      ]
    );
  } catch (err) {
    console.error('Failed to write audit event:', err);
  }
}
