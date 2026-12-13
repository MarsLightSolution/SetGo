// Per-request context (request id, user id) that the logger reads, so every log line
// written while handling a request can be tied back to it without passing ids around.

const { AsyncLocalStorage } = require('async_hooks');
const crypto = require('crypto');

const storage = new AsyncLocalStorage();

// Accept an id from nginx ($request_id) or the client only if it looks like an id,
// so nothing odd can be injected into the logs.
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

function newRequestId() {
  return crypto.randomUUID();
}

function requestContext(req, res, next) {
  const incoming = req.get('x-request-id');
  const requestId = incoming && SAFE_ID.test(incoming) ? incoming : newRequestId();
  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  storage.run({ requestId }, next);
}

function getContext() {
  return storage.getStore();
}

// Called once the user is known (auth middleware), so later lines carry the user id.
function setUserId(userId) {
  const context = storage.getStore();
  if (context && userId) context.userId = String(userId);
}

module.exports = { requestContext, getContext, setUserId, newRequestId };
