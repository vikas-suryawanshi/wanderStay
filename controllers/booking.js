const Listing = require("../models/listing");
const Booking = require("../models/booking");
const Notification = require("../models/notification")

module.exports.getBookingForm = async(req,res)=>{
    let listings = await Listing.findById(req.params.id);
    if(!listings){
        req.flash("error", "This property is no longer available.")
        return res.redirect("/listings/")
    }
    res.render("listings/booking.ejs",{listings});
};

module.exports.getAvailability = async(req,res)=>{
    let {id} = req.params;
    const listing = await Listing.findById(id);

    if(!listing){
        return res.status(404).json({
            error:"Listing not found."
        })
    }
    const bookings = await Booking.find({
        listing:id,
        $or:[
            {status:"confirmed"},
            {
                status:"pending",
                paymentExpiry:{$gt:new Date()}
            }
        ]
    }).select("checkIn checkOut");

    const unAvailableDates = bookings.map(booking => ({
        checkIn : booking.checkIn,
        checkOut:booking.checkOut
    }));
    res.json({unAvailableDates});
}


module.exports.createBooking = async(req,res)=>{
    const listing = await Listing.findById(req.params.id);

    if(!listing){
        req.flash("error","This listing is no longer available.");
        return res.redirect("/listings");
    }
    let user = req.user._id;
    let {checkIn,checkOut,guests} = req.body;

    if(!checkIn || !checkOut || !guests){
        req.flash("error","Please fill in all booking details correctly.");
        return res.redirect(`/listings/${req.params.id}`);
    }

    checkIn = new Date(checkIn);
    checkOut = new Date(checkOut);
    guests = Number(guests);
    if(!Number.isInteger(guests) || guests < 1){
        req.flash("error","Please enter a valid number of guests.")
        return res.redirect(`/listings/${req.params.id}/book`);
    }

    if(Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime()) || checkIn >= checkOut){
        req.flash("error","Please select valid check-in and check-out dates.");
        return res.redirect(`/listings/${req.params.id}/book`);
    }

    let existingBookings = await Booking.findOne({
        listing: req.params.id,
        checkIn:{$lt:checkOut},
        checkOut:{$gt:checkIn},
        $or: [
            {
                status:"confirmed"
            },
            {
                status:"pending",
                paymentExpiry: {
                    $gt: new Date()
                }
            }
        ]
    });
    if(existingBookings){
        req.flash("error","These dates are not available. Please select diffrent dates.");
        return res.redirect(`/listings/${req.params.id}`);
    }
    let numberOfNights = (checkOut-checkIn)/(24*60*60*1000);
    let totalPrice = Number(((listing.price * numberOfNights)*1.18).toFixed(2));

    let booking = new Booking({
        user:user,
        listing:listing._id,
        checkIn:checkIn,
        checkOut:checkOut,
        guests: guests,
        totalPrice: totalPrice,
        status:"pending",
        paymentStatus:"pending",
        paymentExpiry: new Date(Date.now() + 15 * 60 * 1000),
    })

    await booking.save();
    req.flash("success","Booking created! Please complete your payment.");
    return res.redirect(`/bookings/${booking._id}`);
}

module.exports.myBookings = async(req,res)=>{
    let user = req.user._id;
    let myBookings = await Booking.find({user:user}).populate("listing");
    res.render("bookings/index.ejs", { myBookings });
}

module.exports.showBooking = async(req,res)=>{
    let {id} = req.params;
    let user = req.user._id;
    const booking = await Booking.findById(id).populate("listing").populate("user");
    if(!booking){
        req.flash("error", "Booking not found. Please try again.");
        return res.redirect(`/bookings`);
    }
    if(!booking.user || !user.equals(booking.user._id)){
        req.flash("error", "You are not authorized to view this booking.");
        return res.redirect("/bookings");
    }
    res.render("bookings/show.ejs",{booking});
}

module.exports.cancelBooking = async(req,res)=>{
    let {id} = req.params;
    let user = req.user._id;
    const booking = await Booking.findOne({_id:id,user:user}).populate({path:"listing",populate:{path:"owner"}});

    if(!booking){
        req.flash("error", "Booking not found. Please try again.");
        return res.redirect(`/bookings`);
    }
    if(booking.status === "pending" || booking.status === "confirmed"){
        // for paid booking refund
        if(booking.paymentStatus === "paid"){
            booking.paymentStatus = "refund_pending";
            booking.cashfreeRefundOrderId = booking.cashfreeOrderId;
        }
        booking.status = "cancelled";
        await booking.save();
        if(booking.listing?.owner?._id){
            await Notification.create({
                recipient:booking.listing.owner._id,
                type:"cancellation",
                message:"A guest has cancelled their reservation.",
                link:`/host/bookings/${booking._id}`,
            })
        }
        req.flash("success", "Your reservation has been cancelled successfully.");
    }else{
        req.flash("error", "This reservation cannot be cancelled.");
    }
    res.redirect(`/bookings/${req.params.id}`);
}

module.exports.updateHostBookingStatus = async(req,res)=>{
    let {id} = req.params;
    let status = req.body.status;
    const booking = await Booking.findById(id).populate("user").populate({path:"listing",populate:{path:"owner"}});

    if(!booking){
        req.flash("error","Booking not found. Please try again.");
        return res.redirect(`/host/bookings/${req.params.id}`);
    }

    if(!booking.listing?.owner || booking.listing.owner._id.toString() !== req.user._id.toString()){
        req.flash("error","You are not authorized to update this booking.");
        return res.redirect("/host/bookings");
    }
    
    let previousStatus = booking.status;

    if(booking.status === status){
        req.flash("error","The booking is already in this status.");
        return res.redirect(`/host/bookings/${req.params.id}`);
    }
    if(booking.status === "pending"){
        if(status === "cancelled"){
            booking.status = status;
            await booking.save();
            req.flash("success","Booking status updated successfully.");
        }else{
            req.flash("error","This status change is not allowed.");
        }
    }else if (booking.status === "confirmed"){
        if(status === "cancelled"){
            booking.status = status;
            await booking.save();
            req.flash("success","Booking status updated successfully.");
        }
        else{
            req.flash("error","Booking will be marked as completed automatically after checkout.");
        }
    }else {
        req.flash("error", "This status change is not allowed.");
    }

    if(status === "cancelled" && previousStatus !== "cancelled" && booking.status === "cancelled" && booking.user?._id){
        await Notification.create({
            recipient:booking.user._id,
            type:"cancellation",
            message:"Your reservation has been cancelled by the host. Please review your booking details.",
            link:`/bookings/${booking._id}`,
        });
    }
    
    res.redirect(`/host/bookings/${req.params.id}`);
}
module.exports.hostBookings = async(req,res)=>{
    let owner = req.user._id;
    const hostListings = await Listing.find({owner:owner});
    const listingIds = hostListings.map(listing => listing._id);
    const hostBookings = await Booking.find({listing:{$in:listingIds}}).populate("listing").populate("user");
    res.render("bookings/hostBookings.ejs",{hostBookings});
}

module.exports.showHostBooking = async(req,res)=>{
    let {id} = req.params;
    let currUser = req.user._id;

    const booking = await Booking.findById(id).populate({path:"listing", populate:{path:"owner"}}).populate("user");
    if(!booking){
        req.flash("error","Booking not found. Please try again.");
        return res.redirect("/host/bookings");
    }
    if(!booking.listing?.owner ||  !currUser.equals(booking.listing.owner._id)){
        req.flash("error", "You are not authorized to view this booking.");
        return res.redirect("/host/bookings");
    }
    res.render("bookings/hostBookingsDetails",{booking});
}