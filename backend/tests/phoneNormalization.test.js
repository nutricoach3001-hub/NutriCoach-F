/**
 * Verification Test Suite for Phone Number Normalization During Login
 *
 * Tests the 14 exact cases specified:
 * 1.  9993742668 -> LOGIN SUCCESS
 * 2.  +919993742668 -> LOGIN SUCCESS
 * 3.  +91 9993742668 -> LOGIN SUCCESS
 * 4.  919993742668 -> LOGIN SUCCESS
 * 5.  91 9993742668 -> LOGIN SUCCESS
 * 6.  0919993742668 -> LOGIN SUCCESS
 * 7.  99937 42668 -> LOGIN SUCCESS
 * 8.  Wrong phone number -> INVALID CREDENTIALS
 * 9.  Correct phone + wrong password -> INVALID CREDENTIALS
 * 10. Same phone existing as both Client and Coach: Client-format phone + client password + Client Portal -> CLIENT LOGIN SUCCESS
 * 11. Same phone existing as both Client and Coach: Coach-format phone + coach password + Coach Portal -> COACH LOGIN SUCCESS
 * 12. Client credentials + Coach Portal -> INVALID CREDENTIALS
 * 13. Coach credentials + Client Portal -> INVALID CREDENTIALS
 * 14. Admin login with +91 / 091 / formatted number -> ADMIN LOGIN SUCCESS
 */

import dotenv from 'dotenv';
dotenv.config();
import bcrypt from 'bcryptjs';
import { login } from '../controllers/authController.js';
import { normalizePhone } from '../utils/phoneUtils.js';
import Admin from '../models/Admin.js';
import Coach from '../models/Coach.js';
import Client from '../models/Client.js';

// In-memory data store for isolated unit-level verification
const db = {
  admins: new Map(),
  coaches: new Map(),
  clients: new Map()
};

const hashPassword = async (pwd) => {
  const salt = await bcrypt.genSalt(10);
  return await bcrypt.hash(pwd, salt);
};

function setupMocks() {
  Admin.findOne = async (query) => {
    if (query.phone) return db.admins.get(query.phone) || null;
    return null;
  };
  Admin.countDocuments = async () => db.admins.size;
  Admin.create = async (data) => {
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
    return null;
  };
  Coach.create = async (data) => {
    const hashedPassword = await hashPassword(data.password);
    const doc = {
      _id: 'coach_' + Math.random().toString(36).substr(2, 9),
      name: data.name,
      phone: data.phone,
      password: hashedPassword,
      role: 'coach',
      level: data.level || 'Coach',
      matchPassword: async function (pwd) {
        return await bcrypt.compare(pwd, this.password);
      }
    };
    db.coaches.set(data.phone, doc);
    return doc;
  };

  Client.findOne = async (query) => {
    if (query.phone) return db.clients.get(query.phone) || null;
    return null;
  };
  Client.create = async (data) => {
    const hashedPassword = await hashPassword(data.password);
    const doc = {
      _id: 'client_' + Math.random().toString(36).substr(2, 9),
      name: data.name,
      phone: data.phone,
      password: hashedPassword,
      role: 'client',
      matchPassword: async function (pwd) {
        return await bcrypt.compare(pwd, this.password);
      }
    };
    db.clients.set(data.phone, doc);
    return doc;
  };
}

function createReqRes(body = {}) {
  const req = { body, cookies: {}, headers: {} };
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
  console.log('Running Phone Number Normalization Verification Tests');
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

  // Target account setup with stored 10-digit number: 9993742668
  const targetPhone = '9993742668';
  const clientPassword = 'ClientPassword123';
  const coachPassword = 'CoachPassword123';
  const adminPassword = 'AdminPassword123';

  // Seed Client account with stored phone "9993742668"
  await Client.create({
    name: 'Test Client',
    phone: targetPhone,
    password: clientPassword
  });

  // Seed Coach account with stored phone "9993742668"
  await Coach.create({
    name: 'Test Coach',
    phone: targetPhone,
    password: coachPassword
  });

  // Seed Admin account with stored phone "9993742668"
  await Admin.create({
    name: 'Test Admin',
    phone: targetPhone,
    password: adminPassword
  });

  // 1. 9993742668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '9993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      1,
      'Raw 10 digits "9993742668"'
    );
  }

  // 2. +919993742668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '+919993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      2,
      'With +91 prefix "+919993742668"'
    );
  }

  // 3. +91 9993742668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '+91 9993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      3,
      'With +91 and space "+91 9993742668"'
    );
  }

  // 4. 919993742668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '919993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      4,
      'With country code prefix "919993742668"'
    );
  }

  // 5. 91 9993742668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '91 9993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      5,
      'With country code and space "91 9993742668"'
    );
  }

  // 6. 0919993742668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '0919993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      6,
      'With leading zero and country code "0919993742668"'
    );
  }

  // 7. 99937 42668 -> LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '99937 42668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.success === true && res.jsonBody?.data?.phone === targetPhone,
      7,
      'With internal whitespace "99937 42668"'
    );
  }

  // 8. Wrong phone number -> INVALID CREDENTIALS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '9888888888',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    const err = getError();
    assert(
      res.statusCode === 401 && err?.message === 'Invalid credentials',
      8,
      'Wrong phone number returns generic "Invalid credentials"'
    );
  }

  // 9. Correct phone + wrong password -> INVALID CREDENTIALS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '+91 9993742668',
      password: 'IncorrectPassword',
      role: 'client'
    });
    await login(req, res, next);
    const err = getError();
    assert(
      res.statusCode === 401 && err?.message === 'Invalid credentials',
      9,
      'Correct phone + wrong password returns generic "Invalid credentials"'
    );
  }

  // 10. Same phone existing as both Client and Coach: Client-format phone + client password + Client Portal -> CLIENT LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '+91 9993742668',
      password: clientPassword,
      role: 'client'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.data?.role === 'client' && res.jsonBody?.data?.name === 'Test Client',
      10,
      'Client-format phone + client password + Client Portal'
    );
  }

  // 11. Same phone existing as both Client and Coach: Coach-format phone + coach password + Coach Portal -> COACH LOGIN SUCCESS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '0919993742668',
      password: coachPassword,
      role: 'coach'
    });
    await login(req, res, next);
    assert(
      res.statusCode === 200 && !getError() && res.jsonBody?.data?.role === 'coach' && res.jsonBody?.data?.name === 'Test Coach',
      11,
      'Coach-format phone + coach password + Coach Portal'
    );
  }

  // 12. Client credentials + Coach Portal -> INVALID CREDENTIALS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '+91 9993742668',
      password: clientPassword, // Client password entered on Coach portal
      role: 'coach'
    });
    await login(req, res, next);
    const err = getError();
    assert(
      res.statusCode === 401 && err?.message === 'Invalid credentials',
      12,
      'Client credentials + Coach Portal returns "Invalid credentials"'
    );
  }

  // 13. Coach credentials + Client Portal -> INVALID CREDENTIALS
  {
    const { req, res, next, getError } = createReqRes({
      phone: '0919993742668',
      password: coachPassword, // Coach password entered on Client portal
      role: 'client'
    });
    await login(req, res, next);
    const err = getError();
    assert(
      res.statusCode === 401 && err?.message === 'Invalid credentials',
      13,
      'Coach credentials + Client Portal returns "Invalid credentials"'
    );
  }

  // 14. Admin login with +91 / 091 / formatted number -> ADMIN LOGIN SUCCESS
  {
    const { req: reqA1, res: resA1, next: nextA1, getError: errA1 } = createReqRes({
      phone: '+91 9993742668',
      password: adminPassword,
      role: 'admin'
    });
    await login(reqA1, resA1, nextA1);

    const { req: reqA2, res: resA2, next: nextA2, getError: errA2 } = createReqRes({
      phone: '0919993742668',
      password: adminPassword,
      role: 'admin'
    });
    await login(reqA2, resA2, nextA2);

    assert(
      resA1.statusCode === 200 && !errA1() && resA1.jsonBody?.data?.role === 'admin' &&
      resA2.statusCode === 200 && !errA2() && resA2.jsonBody?.data?.role === 'admin',
      14,
      'Admin login with +91 / 091 / formatted numbers'
    );
  }

  console.log('\n====================================================');
  console.log(`Test Results: ${passedCount}/14 Passed, ${failedCount} Failed`);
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
