// /api/v2/chatbot — the support assistant. Login is optional: with a token the caller's own
// orders can be looked up; without one, order questions answer "please log in" and everything
// else still works. An invalid/expired token gets 401 so the apps refresh it and retry.
const express = require("express");
const verifyJWT = require("../../middlewares/auth.middlewares");
const { limiter } = require("../../middlewares/v2Guards.middleware");
const { ask } = require("../../controller/v2/chatbot.controller");

const router = express.Router();

const optionalAuth = (req, res, next) =>
  req.headers.authorization || req.cookies?.refreshToken ? verifyJWT(req, res, next) : next();

router.post("/ask", limiter(60, 5), optionalAuth, ask);

module.exports = router;
