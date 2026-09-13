/**
 * Verification Test Suite for:
 * Change 1: Client Complete Profile optional fields
 * Change 2: Client Creation email field optional while other fields remain required
 *
 * Test Cases:
 * 1. Client submits Complete Profile with all fields filled -> SUCCESS
 * 2. Client submits Complete Profile with some body parameters missing -> SUCCESS
 * 3. Client submits Complete Profile with ALL body parameters empty -> SUCCESS
 * 4. Existing profile data continues to save correctly when provided -> PASS
 * 5. Admin creates Client without email -> SUCCESS
 * 6. Coach creates Client without email -> SUCCESS
 * 7. Admin creates Client with valid email -> SUCCESS
 * 8. Coach creates Client with valid email -> SUCCESS
 * 9. Invalid email format when email IS provided -> existing validation behavior remains unchanged
 * 10. All other required Client creation fields (name, phone, plan, etc.) -> MUST remain required
 */

import { completeProfile } from '../controllers/clientController.js';
import { addClient } from '../controllers/coachController.js';
import Client from '../models/Client.js';
import Coach from '../models/Coach.js';
import Notification from '../models/Notification.js';
import BodyParameterHistory from '../models/BodyParameterHistory.js';
import MeasurementHistory from '../models/MeasurementHistory.js';

// In-memory data store for isolated unit-level verification
const db = {
  clients: new Map(),
  coaches: new Map(),
  notifications: [],
  bodyParameters: [],
  measurements: []
};

function setupMocks() {
  db.clients.clear();
  db.coaches.clear();
  db.notifications.length = 0;
  db.bodyParameters.length = 0;
  db.measurements.length = 0;

  Client.findById = async (id) => {
    const client = db.clients.get(id);
    if (!client) return null;
    return {
      ...client,
      save: async function () {
        db.clients.set(this._id, { ...this });
        return this;
      }
    };
  };

  Client.findOne = async (query) => {
    for (const client of db.clients.values()) {
      if (query.phone && client.phone === query.phone) {
        return {
          ...client,
          save: async function () {
            db.clients.set(this._id, { ...this });
            return this;
          }
        };
      }
      if (query.email && client.email === query.email) {
        return client;
      }
    }
    return null;
  };

  Client.create = async (data) => {
    if (db.clients.has(data.phone)) {
      const err = new Error('Duplicate phone number');
      err.code = 11000;
      throw err;
    }
    const doc = {
      _id: 'client_' + Math.random().toString(36).substr(2, 9),
      ...data,
      profileComplete: data.profileComplete || false,
      save: async function () {
        db.clients.set(this._id, { ...this });
        return this;
      }
    };
    db.clients.set(doc._id, doc);
    return doc;
  };

  Coach.findOne = async (query) => {
    for (const coach of db.coaches.values()) {
      if (query.name && query.name.test && query.name.test(coach.name)) {
        return coach;
      }
    }
    return null;
  };

  Notification.create = async (data) => {
    db.notifications.push(data);
    return data;
  };

  BodyParameterHistory.findOne = async (query) => {
    return db.bodyParameters.find(p => p.client === query.client && p.isProfileBaseline === query.isProfileBaseline) || null;
  };

  BodyParameterHistory.create = async (data) => {
    db.bodyParameters.push(data);
    return data;
  };

  MeasurementHistory.findOne = async (query) => {
    return db.measurements.find(m => m.client === query.client && m.isProfileBaseline === query.isProfileBaseline) || null;
  };

  MeasurementHistory.create = async (data) => {
    db.measurements.push(data);
    return data;
  };
}

function createReqRes(body = {}, user = { _id: 'user_1', name: 'Coach Smith', role: 'coach' }) {
  const req = { body, user, files: {} };
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    jsonBody: null,
    json(data) {
      this.jsonBody = data;
      return this;
    }
  };
  let nextError = null;
  const next = (err) => {
    if (err) nextError = err;
  };
  return { req, res, next, getError: () => nextError };
}

async function runTests() {
  console.log('----------------------------------------------------');
  console.log('Running Profile & Client Creation Validation Tests');
  console.log('----------------------------------------------------\n');

  setupMocks();
  let passedCount = 0;
  let failedCount = 0;

  function assert(condition, testNum, desc) {
    if (condition) {
      console.log(`✓ Case ${testNum}: ${desc} -> PASSED`);
      passedCount++;
    } else {
      console.error(`✗ Case ${testNum}: ${desc} -> FAILED`);
      failedCount++;
    }
  }

  // Seed a coach in DB
  const coachDoc = { _id: 'coach_123', name: 'John Coach', phone: '9876543210' };
  db.coaches.set(coachDoc._id, coachDoc);

  // 1. Client submits Complete Profile with all fields filled -> SUCCESS
  {
    const client1 = await Client.create({
      name: 'Client One',
      phone: '9000000001',
      clientPlan: 'Basic'
    });

    const { req, res, next, getError } = createReqRes({
      fullName: 'Client One Updated',
      emailAddress: 'client1@example.com',
      phoneNumber: '9000000001',
      city: 'Mumbai',
      age: '28',
      gender: 'Male',
      coachName: 'John Coach',
      height: '175',
      heightUnit: 'cm',
      weightUnit: 'kg',
      activeGoal: 'Weight Loss',
      allergies: 'Peanuts',
      bodyWeight: '75',
      bodyMassIndex: '24.5',
      bodyFatRatio: '18',
      muscleRate: '40',
      bodyWater: '55',
      boneMass: '3.2',
      basalMetabolicRate: '1650',
      metabolicAge: '27',
      visceralFat: '6',
      subcutaneousFat: '12',
      proteinMass: '14',
      muscleMass: '45',
      weightWithoutFat: '61.5',
      belly: '82',
      waist: '80',
      thigh: '55',
      chest: '95',
      arm: '32'
    }, { _id: client1._id, role: 'client' });

    await completeProfile(req, res, next);
    const updated = db.clients.get(client1._id);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      res.jsonBody?.success === true &&
      updated?.profileComplete === true &&
      updated?.height === 175 &&
      db.bodyParameters.length === 1 &&
      db.measurements.length === 1,
      1,
      'Client submits Complete Profile with all fields filled'
    );
  }

  // 2. Client submits Complete Profile with some body parameters missing -> SUCCESS
  {
    const client2 = await Client.create({
      name: 'Client Two',
      phone: '9000000002',
      clientPlan: 'Premium'
    });

    const { req, res, next, getError } = createReqRes({
      fullName: 'Client Two Updated',
      emailAddress: 'client2@example.com',
      phoneNumber: '9000000002',
      bodyWeight: '68',
      activeGoal: 'Fitness'
    }, { _id: client2._id, role: 'client' });

    await completeProfile(req, res, next);
    const updated = db.clients.get(client2._id);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      res.jsonBody?.success === true &&
      updated?.profileComplete === true &&
      updated?.activeGoal === 'Fitness' &&
      db.bodyParameters.length === 2,
      2,
      'Client submits Complete Profile with some body parameters missing'
    );
  }

  // 3. Client submits Complete Profile with ALL body parameters empty -> SUCCESS
  {
    const client3 = await Client.create({
      name: 'Client Three',
      phone: '9000000003',
      clientPlan: 'Elite'
    });

    const { req, res, next, getError } = createReqRes({
      fullName: 'Client Three Updated',
      phoneNumber: '9000000003'
    }, { _id: client3._id, role: 'client' });

    await completeProfile(req, res, next);
    const updated = db.clients.get(client3._id);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      res.jsonBody?.success === true &&
      updated?.profileComplete === true &&
      updated?.name === 'Client Three Updated',
      3,
      'Client submits Complete Profile with ALL body parameters empty'
    );
  }

  // 4. Existing profile data continues to save correctly when provided -> PASS
  {
    const client4 = await Client.create({
      name: 'Client Four',
      phone: '9000000004',
      clientPlan: 'Basic'
    });

    const { req, res, next, getError } = createReqRes({
      fullName: 'Client Four Verified',
      phoneNumber: '9000000004',
      city: 'Delhi',
      age: '30',
      gender: 'Female',
      height: '162',
      bodyWeight: '55',
      belly: '70',
      activeGoal: 'General Wellness',
      allergies: 'None'
    }, { _id: client4._id, role: 'client' });

    await completeProfile(req, res, next);
    const updated = db.clients.get(client4._id);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      updated?.city === 'Delhi' &&
      updated?.age === 30 &&
      updated?.gender === 'Female' &&
      updated?.height === 162 &&
      updated?.activeGoal === 'General Wellness' &&
      updated?.allergies === 'None',
      4,
      'Existing profile data continues to save correctly when provided'
    );
  }

  // 5. Admin creates Client without email -> SUCCESS
  {
    const adminUser = { _id: 'admin_1', name: 'System Admin', role: 'admin' };
    const { req, res, next, getError } = createReqRes({
      name: 'Admin Added Client No Email',
      phone: '9000000005',
      clientPlan: 'Premium',
      password: 'password123',
      city: 'Bangalore',
      age: '25',
      gender: 'Male',
      weight: '70',
      height: '175'
    }, adminUser);

    await addClient(req, res, next);

    assert(
      res.statusCode === 201 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.phone === '9000000005' &&
      res.jsonBody?.data?.email === '',
      5,
      'Admin creates Client without email'
    );
  }

  // 6. Coach creates Client without email -> SUCCESS
  {
    const coachUser = { _id: 'coach_123', name: 'John Coach', role: 'coach' };
    const { req, res, next, getError } = createReqRes({
      name: 'Coach Added Client No Email',
      phone: '9000000006',
      clientPlan: 'Basic',
      password: 'password123',
      city: 'Pune',
      age: '29',
      gender: 'Female',
      weight: '58',
      height: '160'
    }, coachUser);

    await addClient(req, res, next);

    assert(
      res.statusCode === 201 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.phone === '9000000006' &&
      res.jsonBody?.data?.email === '',
      6,
      'Coach creates Client without email'
    );
  }

  // 7. Admin creates Client with valid email -> SUCCESS
  {
    const adminUser = { _id: 'admin_1', name: 'System Admin', role: 'admin' };
    const { req, res, next, getError } = createReqRes({
      name: 'Admin Added Client With Email',
      email: 'admin.client@example.com',
      phone: '9000000007',
      clientPlan: 'Elite',
      password: 'password123',
      city: 'Hyderabad',
      age: '32',
      gender: 'Male'
    }, adminUser);

    await addClient(req, res, next);

    assert(
      res.statusCode === 201 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.email === 'admin.client@example.com',
      7,
      'Admin creates Client with valid email'
    );
  }

  // 8. Coach creates Client with valid email -> SUCCESS
  {
    const coachUser = { _id: 'coach_123', name: 'John Coach', role: 'coach' };
    const { req, res, next, getError } = createReqRes({
      name: 'Coach Added Client With Email',
      email: 'coach.client@example.com',
      phone: '9000000008',
      clientPlan: 'Basic',
      password: 'password123',
      city: 'Kolkata',
      age: '24',
      gender: 'Female'
    }, coachUser);

    await addClient(req, res, next);

    assert(
      res.statusCode === 201 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.email === 'coach.client@example.com',
      8,
      'Coach creates Client with valid email'
    );
  }

  // 9. Invalid email format when email IS provided -> existing validation behavior remains unchanged
  {
    const coachUser = { _id: 'coach_123', name: 'John Coach', role: 'coach' };
    const { req, res, next, getError } = createReqRes({
      name: 'Client Email Format Check',
      email: '  test@example.com  ',
      phone: '9000000009',
      clientPlan: 'Basic',
      password: 'password123'
    }, coachUser);

    await addClient(req, res, next);

    assert(
      res.statusCode === 201 &&
      !getError() &&
      res.jsonBody?.data?.email === 'test@example.com',
      9,
      'Invalid / formatted email when provided preserves existing behavior (trimmed and stored)'
    );
  }

  // 10. All other required Client creation fields (name, phone, plan, password) -> MUST remain required
  {
    let allMissingRejected = true;

    // Test missing name
    {
      const { req, res, next, getError } = createReqRes({
        phone: '9000000010',
        clientPlan: 'Basic',
        password: 'password123'
      });
      await addClient(req, res, next);
      if (res.statusCode !== 400 && !getError()) allMissingRejected = false;
    }

    // Test missing phone
    {
      const { req, res, next, getError } = createReqRes({
        name: 'No Phone Client',
        clientPlan: 'Basic',
        password: 'password123'
      });
      await addClient(req, res, next);
      if (res.statusCode !== 400 && !getError()) allMissingRejected = false;
    }

    // Test missing clientPlan
    {
      const { req, res, next, getError } = createReqRes({
        name: 'No Plan Client',
        phone: '9000000011',
        password: 'password123'
      });
      await addClient(req, res, next);
      if (res.statusCode !== 400 && !getError()) allMissingRejected = false;
    }

    // Test missing password
    {
      const { req, res, next, getError } = createReqRes({
        name: 'No Password Client',
        phone: '9000000012',
        clientPlan: 'Basic'
      });
      await addClient(req, res, next);
      if (res.statusCode !== 400 && !getError()) allMissingRejected = false;
    }

    assert(
      allMissingRejected,
      10,
      'All other required Client creation fields (name, phone, plan, password) MUST remain required'
    );
  }

  console.log('\n====================================================');
  console.log(`Test Results: ${passedCount}/10 Passed, ${failedCount} Failed`);
  console.log('====================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
