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
};