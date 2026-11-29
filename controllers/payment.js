const Booking = require("../models/booking.js");
const cashfree = require("../config/cashfree.js");

module.exports.createCashfreeOrder = async(req,res)=>{
    const {bookingId} = req.body;
    const booking = await Booking.findById(bookingId).populate("user").populate("listing");

    if(!booking){
        req.flash("error","Booking not found.");
        return res.redirect("/listings");
    }
    if(booking.user._id.toString() !== req.user._id.toString()){
        req.flash("error","You are not authorized to meke this payment.");
        return res.redirect("/listings");
    }
    if(booking.paymentStatus === "paid"){
        req.flash("error","Payment is already completed.");
        return res.redirect(`/bookings/${booking._id}`);
    }
    if(booking.status !== "pending"){
        req.flash("error", "this is booking is not available for the payment");
        return res.redirect("/listings");
    }
    const user = booking.user;
    if(!user.email || !user.phone || !user.fullName){
        req.flash("error","Please is complete your profile before payment!");
        return res.redirect(`/bookings/${booking._id}`);
    }
    
};