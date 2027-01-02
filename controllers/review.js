const Listing = require("../models/listing");
const Review = require("../models/review.js");

module.exports.createReview = async(req,res)=>{
    let listing=await Listing.findById(req.params.id);
    if(!listing){
        req.flash("error","Listing not found.");
        return res.redirect("/listings");
    }

    let newReview= new Review(req.body.review);
    newReview.author = req.user._id;
    await newReview.save();

    listing.reviews.push(newReview._id);
    await listing.save();
    req.flash("success","new Review created!");
    res.redirect(`/listings/${listing.id}`)
};


module.exports.destroyReview = async(req,res)=>{
    let {id, reviewId}=req.params;

    await Listing.findByIdAndUpdate(id,{$pull:{reviews:reviewId}});
    await Review.findByIdAndDelete(reviewId);
    req.flash("success","Review deleted succesfully");
    res.redirect(`/listings/${id}`)
};