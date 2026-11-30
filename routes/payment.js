const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync.js");
const {isLoggedIn} = require("../middleware.js");
const paymentController = require("../controllers/payment.js");

router.route("/payment")
.post(isLoggedIn,wrapAsync(paymentController.createCashfreeOrder));

module.exports = router;