const mongoose = require("mongoose");

const Listing = require("./models/listing");
const Booking = require("./models/booking.js");
const Review = require("./models/review.js");

const {listingSchema,reviewSchema}=require("./Schema/Schema.js");
const ExpressError=require("./utils/ExpressError.js");

// Helper safely handle mongodb ids

const sameId = (first,second) => {
    const firstId = first?._id || first;
    const secondId = second?._id || second;
    return String(firstId) === String(secondId);
};

// helper validate mongodb ids
const isValidId = (id) => mongoose.isObjectIdOrHexString(id);

// Aunthetication middleware
module.exports.isLoggedIn = (req,res,next)=>{
    if(!req.isAuthenticated()){
        if(req.headers.accept?.includes("application/json")){
            req.session.redirectUrl = "/listings";
        }else{
            req.session.redirectUrl = req.originalUrl;
        }
        req.flash("error",
            "You must be logged in to perform this action. Please log in and try again.");
        return res.redirect("/login");
    }
    next();
}

// save redirect url
module.exports.saveRedirectUrl=(req,res,next)=>{
    if(req.session.redirectUrl){
        res.locals.redirectUrl = req.session.redirectUrl;
    }
    next();
}

// Listing owner middleware
module.exports.isOwner=async(req,res,next)=>{
    let {id} = req.params;
    if(!isValidId(id)){
        return next(new ExpressError(404, "Listing Not Found"));
    }
    let listing = await Listing.findById(id);
    if(!listing){
        return next(new ExpressError(404,"Listing Not Found"));
    }
    if(!listing.owner || !sameId(listing.owner , res.locals.currUser?._id)){
        req.flash("error","you don`t have a permitted to modify this listing");
        return res.redirect(`/listings/${id}`);
    }
    next();
}

module.exports.isAuthor=async(req,res,next)=>{
    let {id,reviewId}=req.params;
    let review =await Review.findById(reviewId);
        if(!review.author._id.equals(res.locals.currUser._id)){
            req.flash("error",
                "you don`t have permission to delete this review while you are not author to this review!");
            return res.redirect(`/listings/${id}`);
        }
        next();
}

// validate listing middleware
module.exports.validateListing=(req,res,next)=>{
    let {error}=listingSchema.validate(req.body);
    if(error){
        let errMsg=error.details.map((el)=>el.message).join(",");
        throw new ExpressError(400,errMsg);
    }else{
        next();
    }
}

// validate review middleware
module.exports.validatereview=(req,res,next)=>{
    let {error}=reviewSchema.validate(req.body);
    if(error){
        let errMsg=error.details.map((el)=>el.message).join(",");
        throw new ExpressError(400,errMsg);
    }else{
        next();
    }
}

module.exports.isBookingOwner = async(req,res,next)=>{
    let {id} = req.params;
    const booking = await Booking.findById(id).populate("listing");
    if(!booking){
        req.flash("error","Booking not found. Please try again.");
        return res.redirect(`/host/bookings/${req.params.id}`);
    }
    if(!booking.listing.owner._id.equals(res.locals.currUser._id)){
        req.flash("error","You are not authorized to change this booking status.");
        return res.redirect(`/host/bookings/${req.params.id}`);
    }
    next();
}