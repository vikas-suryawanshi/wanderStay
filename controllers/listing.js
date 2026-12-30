const Listing = require("../models/listing");
const mbxGeocoding = require('@mapbox/mapbox-sdk/services/geocoding');
const mapToken = process.env.MAP_TOKEN;
const geocodingClient = mbxGeocoding({ accessToken: mapToken });
const Booking = require("../models/booking.js");
const User = require("../models/user.js");


module.exports.index = async (req,res)=>{
    let {search} =req.query;
    if(search){
        search = search.trim();
    }
    let allListings;
    if(search){
        allListings = await Listing.find({
            $or:[
                {
                    location:{
                        $regex:search,
                        $options:"i",
                    }
                },
                {
                    title:{
                        $regex:search,
                        $options:"i",
                    }
                },
                {
                    category:{
                        $regex:search,
                        $options:"i",
                    }
                }
            ]
        });
    }else{
        allListings = await Listing.find({});
    }

    // find recommended listings
    let recommendedListings = [];
    if(req.user){
        const user = await User.findById(req.user._id).populate("wishlist");
        if(user){
            const bookings = await Booking.find({user:req.user._id, status:"completed"}).populate("listing");
            const categoryScores = {};
            for(const listing of user.wishlist){
                if(!listing){
                    continue;
                }
                const category = listing.category;
                categoryScores[category] = (categoryScores[category] || 0)+5;
            }
            for(const booking of bookings){
                if(!booking.listing){
                    continue;
                }
                const category = booking.listing.category;
                categoryScores[category] = (categoryScores[category] || 0)+3;
            }
            const preferedCategories = Object.entries(categoryScores).sort((a,b)=> b[1]-a[1]).map(item => item[0]);
            if(preferedCategories.length > 0){
                recommendedListings = await Listing.find(
                    {
                        category:{$in: preferedCategories},
                        _id:{$nin: user.wishlist.filter(listing => listing).map(listing => listing._id)},
                        owner:{$ne: req.user._id},
                    }
                );
            }
            recommendedListings.sort((a,b)=>{
                return preferedCategories.indexOf(a.category)-preferedCategories.indexOf(b.category)
            });
            recommendedListings = recommendedListings.slice(0,4);
        }
    }

    // show popular listings in index page

    let popularListings = [];
    if(!search){
        const bookings = await Booking.find({status:"completed"}).select("listing").lean();
        const bookingCounts = {};
        for(const booking of bookings){
            if(!booking.listing) continue;
            const listingId = booking.listing.toString();
            bookingCounts[listingId] = (bookingCounts[listingId]||0)+1;
        }
        const allPopularListings = await Listing.find({}).populate({
            path: "reviews",
            select: "rating"
        });

        for(const listing of allPopularListings){
            const completedBookings = bookingCounts[listing._id.toString()] || 0;

            const validReviews = listing.reviews.filter(review => review);
            const reviewCount = validReviews.length;
            let averageRating = 0;
            if(reviewCount > 0){
                const totalRating = validReviews.reduce((sum,review) => {
                    return sum+review.rating;
                },0);
                averageRating = totalRating/reviewCount;
            }
            listing.popularityScore = (completedBookings*5)+(averageRating*5)+reviewCount;
        }
        const recommendedIds = recommendedListings.map(listing => listing._id.toString());

        popularListings = allPopularListings.filter(listing => !recommendedIds.includes(listing._id.toString())).sort((a,b) => b.popularityScore - a.popularityScore).slice(0,4);
    }
    let wishlist = req.user? req.user.wishlist:[];
    res.render("listings/index.ejs",{allListings,search,wishlist,recommendedListings,popularListings});
};

module.exports.renderNewForm = (req,res)=>{
    res.render("listings/new.ejs",{source: req.query.source});
};

module.exports.newListing = async (req,res)=>{
    let response = await geocodingClient.forwardGeocode({
        query: req.body.listing.location,
        limit: 1,
    }).send();

    if(!response.body.features.length){
        req.flash("error", "Location could not be found. Please enter a valid Location");
        return res.redirect("/listings/new");
    }

    if(!req.file){
        req.flash("error", "Please upload a property image.");
        return res.redirect("/listings/new");
    }
    let url = req.file.path;
    let filename = req.file.filename;
    const newListing = new Listing(req.body.listing);

    newListing.image = {url ,filename};
    newListing.owner = req.user._id;
    newListing.geometry = response.body.features[0].geometry;

    await newListing.save();
    req.flash("success", "Your property has been successfully published on WanderStay.");

    if(req.query.source == "myProperties"){
        return res.redirect("/host/properties");
    }else if(req.query.source == "hostDashboard"){
        return res.redirect("/host/dashboard");
    }
    res.redirect("/listings");
};

module.exports.showListing = async(req,res)=>{
    let {id}=req.params;
    const listings=await Listing.findById(id)
    .populate({path:"reviews",populate:{path:"author"}})
    .populate("owner");
    if(!listings){
        req.flash("error","The property you're looking for does not exist.")
        return res.redirect(`/listings`)
    }
    let similarProperties = await Listing.find({
        _id: {$ne: listings._id},
        location: listings.location,
        price: {
            $gte: listings.price-1000,
            $lte: listings.price+1000
        },
        category:listings.category
    }).limit(4)
    res.render("listings/show.ejs",{listings,similarProperties});
};

module.exports.renderEditForm = async(req,res)=>{
    let {id}=req.params;
    const listing=await Listing.findById(id);
    if(!listing){
        req.flash("error","The property you're looking for does not exist.")
        return res.redirect(`/listings`)
    }
    let originalImageUrl = listing.image?.url || "";
    originalImageUrl=originalImageUrl.replace("/upload","/upload/h_300/w_250");
    res.render("listings/edit.ejs",{listing,originalImageUrl,source:req.query.source});
};

module.exports.updateListing = async(req,res)=>{
    let {id}=req.params;
    let updateListing = await Listing.findByIdAndUpdate(id,req.body.listing,{ new:true , runValidators: true });

    if(!updateListing){
        req.flash("error", "The property you're looking for does not exist.");
        return res.redirect("/listings");
    }
    if(req.file){
        let url = req.file.path;
        let filename = req.file.filename;
        updateListing.image = {url ,filename};
        await updateListing.save();
    };

    req.flash("success","Your property has been successfully updated.");
    if(req.query.source == "myProperties"){
        return res.redirect("/host/properties");
    }
    res.redirect(`/listings/${id}`)
};


module.exports.destroyListing = async(req,res)=>{
    let {id} = req.params;
    const deleteListing = await Listing.findByIdAndDelete(id);
    if(!deleteListing){
        req.flash("error", "The property you're trying to delete does not exist.");
        return res.redirect("/listings");
    }

    req.flash("success","Your property has been successfully deleted.");

    if(req.query.source == "myProperties"){
        return res.redirect("/host/properties");
    }
    res.redirect("/listings");
};