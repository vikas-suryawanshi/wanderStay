const Listing = require("../models/listing");
const Booking = require("../models/booking");
const Notification = require("../models/notification")

module.exports.getBookingForm = async(req,res)=>{
    let listings = await Listing.findById(req.params.id);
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
    const bookings = await Booking.find({listing:id, status:{$ne:"cancelled"}}).select("checkIn checkOut");

    const unAvailableDates = bookings.map(booking => ({
        checkIn : booking.checkIn,
        checkOut:booking.checkOut
    }));
    res.json({unAvailableDates});
}


module.exports.createBooking = async(req,res)=>{
    let listing = await Listing.findById(req.params.id).populate("owner");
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

    if(checkIn>=checkOut){
        req.flash("error","Please select valid check-in and check-out dates.");
        return res.redirect(`/listings/${req.params.id}/book`);
    }

    let existingBookings = await Booking.find({
        listing: req.params.id,
        status:{
            $ne: "cancelled",
        }
    })
    for(const booking of existingBookings){
        if(!(booking.checkOut<=checkIn || checkOut<=booking.checkIn)){
            req.flash("error","These dates are not available. Please select different dates.");
            return res.redirect(`/listings/${req.params.id}`);
        }
    }
    let numberOfNights = (checkOut-checkIn)/(24*60*60*1000);
    let totalPrice = (listing.price * numberOfNights)*1.18;

    let booking = new Booking({
        user:user,
        listing:listing._id,
        checkIn:checkIn,
        checkOut:checkOut,
        guests: guests,
        totalPrice: totalPrice,
        status:"pending",
        paymentStatus:"pending",
    })
    await booking.save();
    await Notification.create({
        recipient:user,
        type:"booking",
        message:"Your reservation has been succesfully created. Thank you for choosing wanderStay!",
        link:`/bookings/${booking._id}`,
    });
    await Notification.create({
        recipient:listing.owner._id,
        type:"booking",
        message:"New booking request recived. Please review the details!",
        link:`/host/bookings/${booking._id}`
    });
    req.flash("success","Your reservation has been confirmed by succesfully.");
    return res.redirect(`/listings/${req.params.id}`);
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
    if(!(user.equals(booking.user._id))){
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
        booking.status = "cancelled";
        await booking.save();
        await Notification.create({
            recipient:booking.listing.owner._id,
            type:"cancellation",
            message:"A guest has cancel their reservation.",
            link:`/host/bookings/${booking._id}`,
        })
        req.flash("success", "Your reservation has been cancelled by succesfully.");
    }else{
        req.flash("error", "This reservation cannot be canclled.");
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
    if(booking.listing.owner._id.toString() !== req.user._id.toString()){
        req.flash("error","You are not authorized to update this booking.");
        return res.redirect("/host/bookings");
    }
    let previousStatus = booking.status;
    if(booking.status === status){
        req.flash("error","The booking is already in this status.");
        return res.redirect(`/host/bookings/${req.params.id}`);
    }
    if(booking.status === "pending"){
        if(status === "confirmed" || status === "cancelled"){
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
    if(status === "cancelled" && previousStatus !== "cancelled" && booking.status === "cancelled"){
        await Notification.create({
            recipient:booking.user._id,
            type:"cancellation",
            message:"Your reservation has been cancelled by the host. Please review your booking details.",
            link:`/bookings/${booking._id}`,
        });
    }
    if(status === "confirmed" && previousStatus === "pending" && booking.status === "confirmed"){
        await Notification.create({
            recipient:booking.user._id,
            type:"booking_update",
            message:"Great news! Your reservation has been confirmed by the host.",
            link:`/bookings/${booking._id}`,
        });
    };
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
    const booking = await Booking.findById(id).populate("listing").populate("user");
    if(!booking){
        req.flash("error","Booking not found. Please try again.");
        return res.redirect("/host/bookings");
    }
    if(!(currUser.equals(booking.listing.owner._id))){
        req.flash("error", "You are not authorized to view this booking.");
        return res.redirect("/host/bookings");
    }
    res.render("bookings/hostBookingsDetails",{booking});
}