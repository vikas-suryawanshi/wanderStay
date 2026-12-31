const express = require("express");
const router = express.Router();
const wrapAsync=require("../utils/wrapAsync.js");
const bookingController = require("../controllers/booking.js");
const {isLoggedIn,isBookingOwner} = require("../middleware.js");

router.route("/listings/:id/book")
.get(isLoggedIn,wrapAsync(bookingController.getBookingForm))
.post(isLoggedIn,wrapAsync(bookingController.createBooking));


router.route("/listings/:id/availability")
.get(isLoggedIn,wrapAsync(bookingController.getAvailability));


router.route("/bookings")
.get(isLoggedIn,wrapAsync(bookingController.myBookings));

router.route("/bookings/:id")
.get(isLoggedIn,wrapAsync(bookingController.showBooking));


router.route("/bookings/:id/cancel")
.post(isLoggedIn,wrapAsync(bookingController.cancelBooking));

router.route("/host/bookings")
.get(isLoggedIn,wrapAsync(bookingController.hostBookings));

router.route("/host/bookings/:id")
.get(isLoggedIn,wrapAsync(bookingController.showHostBooking));

router.route("/host/bookings/:id/status")
.post(isLoggedIn,isBookingOwner,wrapAsync(bookingController.updateHostBookingStatus));


module.exports=router;