import assert from 'node:assert/strict';
import { uploadDietPlan, getClientDietPlan, getMyDietPlan } from '../controllers/dietController.js';
import DietPlan from '../models/DietPlan.js';
import Client from '../models/Client.js';
import Notification from '../models/Notification.js';

const clients = new Map([
  ['clientA', { _id: 'clientA', coach: { toString: () => 'coach1' } }],
  ['clientB', { _id: 'clientB', coach: { toString: () => 'coach1' } }],
  ['clientC', { _id: 'clientC', coach: { toString: () => 'coach2' } }],
  ['clientUnassigned', { _id: 'clientUnassigned', coach: null }],
]);
const plans = [
  { _id: 'sharedPlan', client: null, coach: 'coach1', beginner: 'Legacy shared template', rows: [], principles: [], fileUrl: { secure_url: null, public_id: null } },
  { _id: 'planB', client: 'clientB', coach: 'coach1', beginner: 'Legacy B text', intermediate: '', advanced: '', weightLoss: '', title: '', rows: [], hydration: '', caution: '', principles: [], fileUrl: { secure_url: 'https://example.com/b.pdf', public_id: 'b_pdf' } },
];
const notifications = [];

const wrapPlan = (doc) => {
  if (!doc) return null;
  const wrapped = { ...doc };
  wrapped.save = async function () {
    const idx = plans.findIndex((p) => p._id === this._id);
    const plain = { ...this };
    delete plain.save;
    if (idx >= 0) plans[idx] = plain;
    return this;
  };
  return wrapped;
};

Client.findById = async (id) => clients.get(id) || null;
DietPlan.findOne = (query) => {
  const match = plans.find((p) => {
    if ('client' in query && p.client !== query.client) return false;
    if ('coach' in query && p.coach !== query.coach) return false;
    return true;
  }) || null;
  const result = wrapPlan(match);
  return {
    then: (res, rej) => Promise.resolve(result).then(res, rej),
    sort: async () => result,
  };
};
DietPlan.create = async (data) => {
  if (plans.some((p) => p.client && p.client === data.client)) {
    throw new Error('Duplicate client diet plan');
  }
  const doc = { _id: `plan-${plans.length + 1}`, ...data };
  plans.push(doc);
  return wrapPlan(doc);
};
Notification.create = async (data) => {
  notifications.push(data);
  return data;
};

const callHandler = async (handler, req) => {
  let statusCode = 200;
  let body = null;
  let error = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; },
  };
  await handler(req, res, (err) => { error = err; });
  return { statusCode, body, error };
};

// 1. Missing clientId rejected
let r = await callHandler(uploadDietPlan, { user: { _id: 'coach1', role: 'coach' }, body: { title: 'Test' } });
assert.equal(r.statusCode, 400);
assert.match(r.error.message, /clientId is required/);

// 2. Unauthorized coach rejected on upload & read (other coach + unassigned client)
r = await callHandler(uploadDietPlan, { user: { _id: 'coach1', role: 'coach' }, body: { clientId: 'clientC', title: 'Hijack' } });
assert.equal(r.statusCode, 403);
r = await callHandler(getClientDietPlan, { user: { _id: 'coach1', role: 'coach' }, params: { clientId: 'clientC' } });
assert.equal(r.statusCode, 403);
r = await callHandler(getClientDietPlan, { user: { _id: 'coach1', role: 'coach' }, params: { clientId: 'clientUnassigned' } });
assert.equal(r.statusCode, 403);

// 3. Empty brand-new plan rejected
r = await callHandler(uploadDietPlan, {
  user: { _id: 'coach1', role: 'coach' },
  body: { clientId: 'clientA', title: '  ', rows: [{ time: '', meal: '', foodItem: ' ', suggestedQuantity: '' }], principles: ['  '] }
});
assert.equal(r.statusCode, 400);

// 4. Client with no personal plan returns null (never coach-wide client: null plan!)
r = await callHandler(getClientDietPlan, { user: { _id: 'coach1', role: 'coach' }, params: { clientId: 'clientA' } });
assert.equal(r.statusCode, 200);
assert.equal(r.body.data, null);

r = await callHandler(getMyDietPlan, { user: { _id: 'clientA', role: 'client' } });
assert.equal(r.statusCode, 200);
assert.equal(r.body.data, null);

// 5. Create structured diet plan for Client A (preserves continuation row, drops blank row)
r = await callHandler(uploadDietPlan, {
  user: { _id: 'coach1', role: 'coach' },
  body: {
    clientId: 'clientA',
    title: 'Week 1 Plan',
    rows: [
      { time: '6:30 AM', meal: 'Early Morning', foodItem: 'Warm water', suggestedQuantity: '1 glass' },
      { time: '', meal: '', foodItem: 'Soaked almonds', suggestedQuantity: '5' },
      { time: ' ', meal: '', foodItem: '', suggestedQuantity: '' },
    ],
    hydration: '3.5 L',
    caution: 'Avoid sugary drinks',
    principles: ['Protein in every meal', '   '],
  }
});
assert.equal(r.statusCode, 201);
assert.equal(r.body.data.rows.length, 2);
assert.equal(r.body.data.rows[1].foodItem, 'Soaked almonds');
assert.deepEqual(r.body.data.principles, ['Protein in every meal']);
assert.equal(notifications.at(-1).recipientId, 'clientA');

// 6. Client B legacy plan & PDF untouched; updating Client B via FormData JSON strings preserves legacy data
r = await callHandler(uploadDietPlan, {
  user: { _id: 'admin1', role: 'admin' },
  body: {
    clientId: 'clientB',
    rows: JSON.stringify([{ time: '8:00 AM', meal: 'Breakfast', foodItem: 'Oats', suggestedQuantity: '1 bowl' }]),
    principles: JSON.stringify(['Control portions']),
  }
});
assert.equal(r.statusCode, 201);
assert.equal(r.body.data.coach, 'coach1'); // preserved!
assert.equal(r.body.data.beginner, 'Legacy B text'); // preserved!
assert.equal(r.body.data.fileUrl.secure_url, 'https://example.com/b.pdf'); // preserved!
assert.equal(r.body.data.rows.length, 1);

// 7. Invalid JSON rejected cleanly
r = await callHandler(uploadDietPlan, {
  user: { _id: 'coach1', role: 'coach' },
  body: { clientId: 'clientA', rows: '{not-json' }
});
assert.equal(r.statusCode, 400);

// 8. Client A & Client B remain completely isolated
const aPlan = await callHandler(getMyDietPlan, { user: { _id: 'clientA', role: 'client' } });
const bPlan = await callHandler(getMyDietPlan, { user: { _id: 'clientB', role: 'client' } });
assert.equal(aPlan.body.data.title, 'Week 1 Plan');
assert.equal(bPlan.body.data.title, '');
assert.equal(aPlan.body.data.rows.length, 2);
assert.equal(bPlan.body.data.rows.length, 1);

console.log('ALL 8 DIET PLAN ISOLATION CHECKS PASSED');
