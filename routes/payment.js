const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync.js");
const {isLoggedIn} = require("../middleware.js");
const paymentController = require("../controllers/payment.js");

router.route("/payment")
.post(isLoggedIn,wrapAsync(paymentController.createCashfreeOrder));

router.route("/payment/verify")
.get(isLoggedIn,wrapAsync(paymentController.verifyCashfreePayment));

router.route("/payment/webhook")
.post(wrapAsync(paymentController.cashfreeWebhook));

router.route("/payment/refund/:id")
.post(isLoggedIn,wrapAsync(paymentController.createCashfreeRefund));

router.route("/payment/refund/:id/status")
.get(isLoggedIn,wrapAsync(paymentController.checkCashfreeRefundStatus));

module.exports = router;


