// /api/v2/payments — checkout. POST /initiate checks and normalises the checkout details
// (postal code AZ + 4 digits), optionally saves the address to the profile (saveAddress: true),
// then hands the request to the existing /api/payments/initiate handler, unchanged.
const express = require("express");
const verifyJWT = require("../../middlewares/auth.middlewares");
const { limiter } = require("../../middlewares/v2Guards.middleware");
const { prepareCheckout } = require("../../controller/v2/shipping.controller");
const paymentRoutes = require("../payment-proxy.routes");

const router = express.Router();

// req.url is "/initiate" here, which the existing router matches.
router.post("/initiate", verifyJWT, limiter(30), prepareCheckout, paymentRoutes);

module.exports = router;
