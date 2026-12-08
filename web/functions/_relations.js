const ID = /^eon_[0-9a-f]{10}$/;
const TYPES = new Set(['collaborates','mentors','peer','depends_on','communicates']);
export function validEntityId(value) { return typeof value === 'string' && ID.test(value); }
export function normalizeRelationInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_payload' };
  const action = body.action;
  if (!['create','accept','block'].includes(action)) return { error: 'bad_action' };
  if (!validEntityId(body.actor) || !validEntityId(body.peer) || body.actor === body.peer) return { error: 'bad_entities' };
  if (action === 'create') {
    const type = typeof body.type === 'string' ? body.type : 'peer';
    if (!TYPES.has(type)) return { error: 'bad_relation_type' };
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
    return { value: { action, actor: body.actor, peer: body.peer, type, note } };
  }
  return { value: { action, actor: body.actor, peer: body.peer } };
}
