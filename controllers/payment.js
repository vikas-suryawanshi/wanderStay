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
    const amount = Number(booking.totalPrice);
    if(!Number.isFinite(amount) || amount<=0){
        req.flash("error","Invalid paymnet amount!");
        return res.redirect(`/bookings/${booking._id}`);
    }
    const orderId = `order_${booking._id}_${Date.now()}`;
    const request = {
        order_id : orderId,
        order_amount:Number(amount.toFixed(2)),
        order_currency:"INR",
        customer_details :{
            customer_id:booking.user._id.toString(),
            customer_name:booking.user.fullName,
            customer_email:booking.user.email,
            customer_phone:booking.user.phone,
        },
        order_meta:{
            return_url: `http://localhost:8080/payment/verify?order_id={order_id}`,
        },
    };
    let response;
    try{
        response = await cashfree.PGCreateOrder(request);
    }catch(error){
        console.error(
            "Cashfree Order Error:",
            error.response?.data || error.message
        );
        return res.status(502).json({
            success:false,
            message:"Unable to initiate payment. Please try again!",
        });
    };
    const cashfreeOrder = response.data;

    booking.cashfreeOrderId = cashfreeOrder.order_id;
    await booking.save();
    res.json({
        success:true,
        paymentSessionId:cashfreeOrder.payment_session_id,
        orderId:cashfreeOrder.order_id,
    });
}