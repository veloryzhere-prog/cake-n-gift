import assert from 'node:assert/strict';
import {
  corsHeaders,
  errorResponse,
  jsonResponse,
  parseAllowedOrigins,
  parseJsonObject,
  preflightResponse,
} from '../supabase/functions/_shared/http.ts';

let passed = 0;
function check(name, run) {
  run();
  passed += 1;
  console.log(`PASS ${name}`);
}

const successResponse = jsonResponse({ success: true }, 200, { requestId: 'req-success' });
const successBody = await successResponse.json();
check('success response carries request ID in body and header', () => {
  assert.equal(successResponse.status, 200);
  assert.equal(successResponse.headers.get('x-request-id'), 'req-success');
  assert.equal(successBody.request_id, 'req-success');
});
check('JSON responses disable caching', () => assert.equal(successResponse.headers.get('cache-control'), 'no-store'));

const failureResponse = errorResponse('Not permitted.', 403, { requestId: 'req-forbidden' });
const failureBody = await failureResponse.json();
check('error response preserves legacy string error and adds code', () => {
  assert.equal(failureResponse.status, 403);
  assert.equal(failureBody.error, 'Not permitted.');
  assert.equal(failureBody.code, 'FORBIDDEN');
  assert.equal(failureBody.retryable, false);
  assert.equal(failureBody.request_id, 'req-forbidden');
});

const explicitRetry = errorResponse('Try again.', 503, { retryable: false, code: 'MAINTENANCE', requestId: 'req-retry' });
const explicitRetryBody = await explicitRetry.json();
check('explicit retryability and error code are retained', () => {
  assert.equal(explicitRetryBody.retryable, false);
  assert.equal(explicitRetryBody.code, 'MAINTENANCE');
});

const validRequest = new Request('https://fn.example', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ order_id: '123', limit: 10 }),
});
const valid = await parseJsonObject(validRequest, 512);
check('bounded parser accepts JSON objects', () => {
  assert.equal(valid.ok, true);
  assert.equal(valid.value.order_id, '123');
});

const malformed = await parseJsonObject(new Request('https://fn.example', { method: 'POST', body: '{' }), 512);
check('bounded parser rejects malformed JSON', () => {
  assert.equal(malformed.ok, false);
  assert.equal(malformed.code, 'INVALID_JSON');
});

const arrayBody = await parseJsonObject(new Request('https://fn.example', { method: 'POST', body: '[]' }), 512);
check('bounded parser rejects arrays and primitives', () => {
  assert.equal(arrayBody.ok, false);
  assert.equal(arrayBody.code, 'INVALID_BODY');
});

const emptyRequired = await parseJsonObject(new Request('https://fn.example', { method: 'POST' }), 512);
const emptyAllowed = await parseJsonObject(new Request('https://fn.example', { method: 'POST' }), 512, { allowEmpty: true });
check('empty body is rejected by default and optionally accepted', () => {
  assert.equal(emptyRequired.ok, false);
  assert.equal(emptyAllowed.ok, true);
  assert.deepEqual(emptyAllowed.value, {});
});

const hugeBody = JSON.stringify({ value: 'x'.repeat(128) });
const tooLarge = await parseJsonObject(new Request('https://fn.example', { method: 'POST', body: hugeBody }), 32);
check('bounded parser rejects oversized request body', () => {
  assert.equal(tooLarge.ok, false);
  assert.equal(tooLarge.status, 413);
  assert.equal(tooLarge.code, 'BODY_TOO_LARGE');
});

const origins = parseAllowedOrigins('https://shop.example, http://localhost:5174');
check('origin parser normalizes valid HTTPS and local development origins', () => {
  assert.deepEqual(origins, ['https://shop.example', 'http://localhost:5174']);
});

check('origin parser rejects insecure non-local origins', () => {
  assert.throws(() => parseAllowedOrigins('http://shop.example'));
});
check('origin parser rejects paths and query strings', () => {
  assert.throws(() => parseAllowedOrigins('https://shop.example/admin'));
});

const allowedHeaders = corsHeaders(new Request('https://fn.example', {
  headers: { Origin: 'https://shop.example' },
}), { methods: 'POST, OPTIONS', allowedOrigins: origins });
const deniedHeaders = corsHeaders(new Request('https://fn.example', {
  headers: { Origin: 'https://attacker.example' },
}), { methods: 'POST, OPTIONS', allowedOrigins: origins });
check('CORS reflects only an explicitly allowed origin', () => {
  assert.equal(allowedHeaders.get('access-control-allow-origin'), 'https://shop.example');
  assert.equal(deniedHeaders.has('access-control-allow-origin'), false);
});

const preflight = preflightResponse(new Request('https://fn.example', {
  method: 'OPTIONS', headers: { Origin: 'https://shop.example' },
}), { methods: 'POST, OPTIONS', allowedOrigins: origins, requestId: 'req-preflight' });
check('preflight responds 204 and carries request correlation', () => {
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('x-request-id'), 'req-preflight');
});

console.log(`\nShared HTTP contract runtime tests: ${passed} passed, 0 failed.`);
