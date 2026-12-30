const express = require("express");
const router = express.Router();

// require utils folder
const wrapAsync=require("../utils/wrapAsync.js");
const {isLoggedIn ,isOwner,validateListing} = require("../middleware.js");
const listingController = require("../controllers/listing.js");
const multer  = require('multer')
const { storage } = require("../cloudnary.js");
const upload = multer({ storage });


// index route or create route
router.route("/")
.get(wrapAsync(listingController.index))
.post(isLoggedIn, upload.single('listing[image]'),validateListing,
    wrapAsync(listingController.newListing));

// new route
router.get("/new",isLoggedIn,listingController.renderNewForm);

// show routes,update,delete
router.route("/:id")
.get(wrapAsync(listingController.showListing))
.put(isLoggedIn,isOwner, upload.single('listing[image]'),validateListing,
    wrapAsync(listingController.updateListing))
.delete(isLoggedIn,isOwner,
    wrapAsync(listingController.destroyListing));


// edit route
router.get("/:id/edit",isLoggedIn,isOwner,
    wrapAsync(listingController.renderEditForm));


module.exports=router;