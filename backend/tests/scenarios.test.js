/**
 * Verification Test Suite for Role-Specific Phone Uniqueness & Authentication
 * 
 * Tests the 10 exact scenarios specified in the business requirement:
 * 1. Existing client phone + create coach with same phone -> PASS
 * 2. Existing coach phone + create client with same phone -> PASS
 * 3. Existing client phone + create another client -> REJECT
 * 4. Existing coach phone + create another coach -> REJECT
 * 5. Same phone + client credentials + client portal -> LOGIN SUCCESS
 * 6. Same phone + coach credentials + coach portal -> LOGIN SUCCESS
 * 7. Same phone + client credentials + coach portal -> INVALID CREDENTIALS
 * 8. Same phone + coach credentials + client portal -> INVALID CREDENTIALS
 * 9. Admin login -> MUST CONTINUE WORKING
 * 10. Existing users with unique phone numbers -> MUST CONTINUE WORKING
 */

import bcrypt from 'bcryptjs';
import { register, login } from '../controllers/authController.js';
import { addCoach, addClient } from '../controllers/coachController.js';
import Admin from '../models/Admin.js';
import Coach from '../models/Coach.js';
import Client from '../models/Client.js';
import Notification from '../models/Notification.js';

// In-memory data store for isolated unit-level verification
const db = {
  admins: new Map(),
  coaches: new Map(),
  clients: new Map(),
  notifications: []
};

// Mock bcrypt helper
const hashPassword = async (pwd) => {
  const salt = await bcrypt.genSalt(10);
  return await bcrypt.hash(pwd, salt);
};

// Setup Model Stubs
function setupMocks() {
  Admin.findOne = async ({ phone }) => {
    return db.admins.get(phone) || null;
  };
  Admin.countDocuments = async () => db.admins.size;
  Admin.create = async (data) => {
    if (db.admins.has(data.phone)) {
      const err = new Error('Duplicate key');
      err.code = 11000;
      throw err;
    }
    const hashedPassword = await hashPassword(data.password);
    const doc = {
      _id: 'admin_' + Date.now(),
      name: data.name,
      phone: data.phone,
      password: hashedPassword,
      role: 'admin',
      matchPassword: async function (pwd) {
        return await bcrypt.compare(pwd, this.password);
      }
    };
    db.admins.set(data.phone, doc);
    return doc;
  };

  Coach.findOne = async (query) => {
    if (query.phone) return db.coaches.get(query.phone) || null;
    if (query.email) {
      for (const c of db.coaches.values()) {
        if (c.email === query.email) return c;
      }
    }
    return null;
  };
  Coach.create = async (data) => {
    if (db.coaches.has(data.phone)) {
      const err = new Error('Duplicate key in coaches');
      err.code = 11000;
      throw err;
    }
    const hashedPassword = await hashPassword(data.password);
    const doc = {
      _id: 'coach_' + Math.random().toString(36).substr(2, 9),
      name: data.name,
      email: data.email || '',
      phone: data.phone,
      password: hashedPassword,
      role: 'coach',
      level: data.level || 'Coach',
      seniorCoach: data.seniorCoach || null,
      activeStatus: data.activeStatus || 'Active',
      profileComplete: data.profileComplete !== undefined ? data.profileComplete : false,
      matchPassword: async function (pwd) {
        return await bcrypt.compare(pwd, this.password);
      }
    };
    db.coaches.set(data.phone, doc);
    return doc;
  };

  Client.findOne = async (query) => {
    if (query.phone) return db.clients.get(query.phone) || null;
    if (query.email) {
      for (const c of db.clients.values()) {
        if (c.email === query.email) return c;
      }
    }
    return null;
  };
  Client.create = async (data) => {
    if (db.clients.has(data.phone)) {
      const err = new Error('Duplicate key in clients');
      err.code = 11000;
      throw err;
    }
    const hashedPassword = data.password ? await hashPassword(data.password) : undefined;
    const doc = {
      _id: 'client_' + Math.random().toString(36).substr(2, 9),
      name: data.name,
      email: data.email || '',
      phone: data.phone,
      password: hashedPassword,
      role: 'client',
      clientPlan: data.clientPlan || '',
      coach: data.coach || null,
      coachName: data.coachName || '',
      subscriptionStartDate: data.subscriptionStartDate || new Date(),
      subscriptionExpiryDate: data.subscriptionExpiryDate || new Date(),
      profileComplete: data.profileComplete || false,
      matchPassword: async function (pwd) {
        if (!this.password) return false;
        return await bcrypt.compare(pwd, this.password);
      }
    };
    db.clients.set(data.phone, doc);
    return doc;
  };

  Notification.create = async (data) => {
    db.notifications.push(data);
    return data;
  };
}

// Mock Express req, res, next helpers
function createReqRes(body = {}, user = null) {
  const req = { body, user, cookies: {}, headers: {} };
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
    },
    cookie() {}
  };
  let nextError = null;
  const next = (err) => {
    if (err) nextError = err;
  };
  return { req, res, next, getError: () => nextError };
}

async function runTests() {
  console.log('----------------------------------------------------');
  console.log('Running Role-Specific Phone & Auth Verification Tests');
  console.log('----------------------------------------------------\n');

  setupMocks();
  let passedCount = 0;
  let failedCount = 0;

  function assert(condition, scenarioNum, desc) {
    if (condition) {
      console.log(`✓ Scenario ${scenarioNum}: ${desc} -> PASSED`);
      passedCount++;
    } else {
      console.error(`✗ Scenario ${scenarioNum}: ${desc} -> FAILED`);
      failedCount++;
    }
  }

  // Pre-seed an admin and a senior coach
  await Admin.create({ name: 'System Admin', phone: '9111111111', password: 'AdminPass123' });
  const seniorCoach = await Coach.create({
    name: 'Senior Coach B',
    email: 'coachb@test.com',
    phone: '8888888888',
    password: 'SeniorCoachPass',
    level: 'Senior Coach'
  });

  // --- Scenario 1: Existing client phone + create coach with same phone -> PASS ---
  {
    const phone = '9876543210';
    // Create initial client
    const { req: reqClient, res: resClient, next: nextClient } = createReqRes({
      name: 'Client Person A',
      email: 'persona_client@test.com',
      phone,
      clientPlan: 'Premium',
      password: 'ClientPassword123'
    }, seniorCoach);
    await addClient(reqClient, resClient, nextClient);

    // Now Senior Coach adds Person A as a Coach with the SAME phone number
    const { req: reqCoach, res: resCoach, next: nextCoach, getError } = createReqRes({
      name: 'Coach Person A',
      email: 'persona_coach@test.com',
      phone,
      city: 'Mumbai',
      gender: 'Male',
      experience: '3 years',
      level: 'Coach',
      password: 'CoachPassword123'
    }, seniorCoach);
    await addCoach(reqCoach, resCoach, nextCoach);

    const coachCreated = db.coaches.get(phone);
    const clientExists = db.clients.get(phone);
    assert(
      resCoach.statusCode === 201 &&
      !getError() &&
      coachCreated &&
      clientExists &&
      coachCreated.seniorCoach === seniorCoach._id,
      1,
      'Existing client phone + create coach with same phone'
    );
  }

  // --- Scenario 2: Existing coach phone + create client with same phone -> PASS ---
  {
    const phone = '8765432109';
    // Create initial coach
    const { req: reqCoach, res: resCoach, next: nextCoach } = createReqRes({
      name: 'Coach Person C',
      email: 'personc_coach@test.com',
      phone,
      city: 'Delhi',
      gender: 'Female',
      experience: '2 years',
      level: 'Coach',
      password: 'CoachPasswordC'
    }, seniorCoach);
    await addCoach(reqCoach, resCoach, nextCoach);

    // Now Senior Coach adds Person C as a Client with the SAME phone number
    const { req: reqClient, res: resClient, next: nextClient, getError } = createReqRes({
      name: 'Client Person C',
      email: 'personc_client@test.com',
      phone,
      city: 'Delhi',
      clientPlan: 'Basic',
      password: 'ClientPasswordC'
    }, seniorCoach);
    await addClient(reqClient, resClient, nextClient);

    const coachExists = db.coaches.get(phone);
    const clientCreated = db.clients.get(phone);
    assert(
      resClient.statusCode === 201 &&
      !getError() &&
      coachExists &&
      clientCreated,
      2,
      'Existing coach phone + create client with same phone'
    );
  }

  // --- Scenario 3: Existing client phone + create another client -> REJECT ---
  {
    const phone = '9876543210'; // already exists as Client Person A
    const { req, res, next, getError } = createReqRes({
      name: 'Duplicate Client',
      email: 'dup_client@test.com',
      phone,
      clientPlan: 'Basic',
      password: 'SomePassword'
    }, seniorCoach);
    await addClient(req, res, next);

    const err = getError();
    assert(
      (res.statusCode === 400 || err !== null) &&
      err?.message.includes('already registered'),
      3,
      'Existing client phone + create another client'
    );
  }

  // --- Scenario 4: Existing coach phone + create another coach -> REJECT ---
  {
    const phone = '8765432109'; // already exists as Coach Person C
    const { req, res, next, getError } = createReqRes({
      name: 'Duplicate Coach',
      email: 'dup_coach@test.com',
      phone,
      level: 'Coach',
      password: 'SomePassword'
    }, seniorCoach);
    await addCoach(req, res, next);

    const err = getError();
    assert(
      (res.statusCode === 400 || err !== null) &&
      err?.message.includes('already registered'),
      4,
      'Existing coach phone + create another coach'
    );
  }

  // Person Dual (phone 9999999999) setup:
  const dualPhone = '9999999999';
  const clientPass = 'ClientSecret123';
  const coachPass = 'CoachSecret456';
  {
    // Register as client
    const { req: rCl, res: sCl, next: nCl } = createReqRes({
      name: 'Dual Client',
      email: 'dual_client@test.com',
      phone: dualPhone,
      clientPlan: 'Elite',
      password: clientPass
    }, seniorCoach);
    await addClient(rCl, sCl, nCl);

    // Add as coach
    const { req: rCo, res: sCo, next: nCo } = createReqRes({
      name: 'Dual Coach',
      email: 'dual_coach@test.com',
      phone: dualPhone,
      level: 'Coach',
      password: coachPass
    }, seniorCoach);
    await addCoach(rCo, sCo, nCo);
  }

  // --- Scenario 5: Same phone + client credentials + client portal -> LOGIN SUCCESS ---
  {
    const { req, res, next, getError } = createReqRes({
      phone: dualPhone,
      password: clientPass,
      role: 'client'
    });
    await login(req, res, next);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.role === 'client' &&
      res.jsonBody?.token,
      5,
      'Same phone + client credentials + client portal'
    );
  }

  // --- Scenario 6: Same phone + coach credentials + coach portal -> LOGIN SUCCESS ---
  {
    const { req, res, next, getError } = createReqRes({
      phone: dualPhone,
      password: coachPass,
      role: 'coach'
    });
    await login(req, res, next);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.role === 'coach' &&
      res.jsonBody?.token,
      6,
      'Same phone + coach credentials + coach portal'
    );
  }

  // --- Scenario 7: Same phone + client credentials + coach portal -> INVALID CREDENTIALS ---
  {
    const { req, res, next, getError } = createReqRes({
      phone: dualPhone,
      password: clientPass, // wrong password for coach portal
      role: 'coach'
    });
    await login(req, res, next);

    const err = getError();
    assert(
      res.statusCode === 401 &&
      err?.message === 'Invalid credentials',
      7,
      'Same phone + client credentials + coach portal'
    );
  }

  // --- Scenario 8: Same phone + coach credentials + client portal -> INVALID CREDENTIALS ---
  {
    const { req, res, next, getError } = createReqRes({
      phone: dualPhone,
      password: coachPass, // wrong password for client portal
      role: 'client'
    });
    await login(req, res, next);

    const err = getError();
    assert(
      res.statusCode === 401 &&
      err?.message === 'Invalid credentials',
      8,
      'Same phone + coach credentials + client portal'
    );
  }

  // --- Scenario 9: Admin login -> MUST CONTINUE WORKING ---
  {
    const { req, res, next, getError } = createReqRes({
      phone: '9111111111',
      password: 'AdminPass123',
      role: 'admin'
    });
    await login(req, res, next);

    assert(
      res.statusCode === 200 &&
      !getError() &&
      res.jsonBody?.success === true &&
      res.jsonBody?.data?.role === 'admin' &&
      res.jsonBody?.token,
      9,
      'Admin login continues working'
    );
  }

  // --- Scenario 10: Existing users with unique phone numbers -> MUST CONTINUE WORKING ---
  {
    // Unique coach only
    const uniqueCoachPhone = '7777777777';
    await Coach.create({
      name: 'Unique Coach',
      email: 'unique_coach@test.com',
      phone: uniqueCoachPhone,
      password: 'UniqueCoachPass'
    });

    // Unique client only
    const uniqueClientPhone = '6666666666';
    await Client.create({
      name: 'Unique Client',
      email: 'unique_client@test.com',
      phone: uniqueClientPhone,
      password: 'UniqueClientPass'
    });

    // 10a. Unique coach logs in on coach portal -> SUCCESS
    const { res: res10a, next: n10a, req: req10a } = createReqRes({
      phone: uniqueCoachPhone,
      password: 'UniqueCoachPass',
      role: 'coach'
    });
    await login(req10a, res10a, n10a);

    // 10b. Unique coach logs in on client portal -> INVALID CREDENTIALS (401)
    const { res: res10b, next: n10b, req: req10b, getError: err10b } = createReqRes({
      phone: uniqueCoachPhone,
      password: 'UniqueCoachPass',
      role: 'client'
    });
    await login(req10b, res10b, n10b);

    // 10c. Unique client logs in on client portal -> SUCCESS
    const { res: res10c, next: n10c, req: req10c } = createReqRes({
      phone: uniqueClientPhone,
      password: 'UniqueClientPass',
      role: 'client'
    });
    await login(req10c, res10c, n10c);

    // 10d. Unique client logs in on coach portal -> INVALID CREDENTIALS (401)
    const { res: res10d, next: n10d, req: req10d, getError: err10d } = createReqRes({
      phone: uniqueClientPhone,
      password: 'UniqueClientPass',
      role: 'coach'
    });
    await login(req10d, res10d, n10d);

    assert(
      res10a.statusCode === 200 &&
      res10b.statusCode === 401 && err10b()?.message === 'Invalid credentials' &&
      res10c.statusCode === 200 &&
      res10d.statusCode === 401 && err10d()?.message === 'Invalid credentials',
      10,
      'Existing users with unique phone numbers continue working'
    );
  }

  console.log('\n====================================================');
  console.log(`Test Results: ${passedCount}/10 Passed, ${failedCount} Failed`);
  console.log('====================================================');

  if (failedCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
