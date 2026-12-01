import test from 'node:test';
import assert from 'node:assert/strict';
import { loginUser, registerUser } from '../controllers/authController.js';
import { verifyToken } from '../middleware/authMiddleware.js';

// Every case here is refused before the database is touched.
const call = async (handler, req) => {
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await handler(req, res, () => assert.fail('request was let through'));
  return res;
};

test('login refuses anything but text, so a query object cannot match an account', async () => {
  for (const body of [undefined, {}, { email: { $ne: null }, password: 'secret1' }, { email: 'a@diu.edu.bd', password: 123456 }]) {
    assert.equal((await call(loginUser, { body })).code, 400, JSON.stringify(body));
  }
});

test('registration enforces required text fields and the password length', async () => {
  const valid = { name: 'A', studentId: '1', email: 'a@diu.edu.bd', password: 'secret1' };
  for (const change of [{ password: '12345' }, { password: undefined }, { name: '  ' }, { email: 5 }]) {
    assert.equal((await call(registerUser, { body: { ...valid, ...change } })).code, 400, JSON.stringify(change));
  }
});

test('a missing or empty bearer token is refused once', async () => {
  for (const authorization of [undefined, 'Bearer', 'Bearer ', 'Basic abc']) {
    assert.equal((await call(verifyToken, { headers: { authorization } })).code, 401, String(authorization));
  }
});
