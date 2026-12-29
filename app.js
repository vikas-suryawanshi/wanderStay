// load enviroment variables
if(process.env.NODE_ENV !== "production"){
    require("dotenv").config();
}


const express=require("express");
const app=express();
const mongoose=require("mongoose");
const path=require("path");

// configuration
const PORT = process.env.PORT || 8080;
const MONGO_URL = process.env.MONGO_URL;

// validate required enviorment variables
if(!MONGO_URL){
    throw new Error("MONGO_URL is missing in enviroment variables.")
}
if(!process.env.SESSION_SECRET){
    throw new Error("SESSION_SECRET is missing in environment variables.")
}

// trust proxy in production (required for secure cookies behind proxy)
if(process.env.NODE_ENV === "production"){
    app.set("trust proxy", 1);
}

// views and public files
app.set("view engine","ejs");
app.set("views",path.join(__dirname,"views"));
app.use(express.static(path.join(__dirname,"public")));

// Request parsers
app.use(express.urlencoded({extended:true}));
app.use(express.json({
    verify: (req,res,buf)=> {
        req.rawBody = buf.toString("utf-8")
    }
}));

// method override
const methodOveride = require("method-override");
app.use(methodOveride("_method"));


// require ejs mate
const ejsMate = require("ejs-mate");
app.engine("ejs",ejsMate);

// require utils folder
const ExpressError=require("./utils/ExpressError.js");
const Notification = require("./models/notification.js");
const startBookingSchedular = require("./utils/bookingSchedular.js");

// require routes folder
const listingsRouter = require("./routes/listing.js");
const reviewsRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");
const bookingRouter = require("./routes/booking.js");
const wishlistRouter = require("./routes/wishlist.js");
const profileRouter = require("./routes/profile.js");
const hostRouter = require("./routes/host.js");
const notificationRouter = require("./routes/notification.js");
const paymentRouter = require("./routes/payment.js");

// session configuration
const session = require("express-session");
const MongoStore = require("connect-mongo").default;
const flash = require("connect-flash");

const sessionOption = {
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store:MongoStore.create({
        mongoUrl: MONGO_URL,
    }),

    cookie:{
        maxAge:7*24*60*60*1000,
        httpOnly:true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
    }
};

// use session and flash
app.use(session(sessionOption));
app.use(flash());

// Passport configuration
const passport = require("passport");
const localStrategy = require("passport-local");
const User = require("./models/user.js");

app.use(passport.initialize());
app.use(passport.session());

passport.use(new localStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// Global locals
app.use(async(req,res,next)=>{
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    res.locals.currUser = req.user;

    if(req.user){
        res.locals.unreadCount = await Notification.countDocuments({
            recipient:req.user._id,
            isRead:false,
        });
    }else{
        res.locals.unreadCount = 0;
    }
    next();
});

// Routes

app.use("/listings",listingsRouter);
app.use("/listings/:id/reviews",reviewsRouter);
app.use("/",userRouter);
app.use("/",bookingRouter);
app.use("/",wishlistRouter);
app.use("/",profileRouter);
app.use("/",hostRouter);
app.use("/",notificationRouter);
app.use("/",paymentRouter);

// page not found middleware
app.use((req,res,next)=>{
    next(new ExpressError(404,"page not found"));
})

// Gobal error handler
app.use((err,req,res,next)=>{
    console.error("GLOBAL ERROR:",err);

    const status = err.status || 500;

    const message = process.env.NODE_ENV === "production"?(status >= 500 ? "Something went wrong. Please try again later.": err.message):err.message || "Something went wrong.";

    res.status(status).render("error.ejs" ,{message});
});

//start application after dtabase connected
async function startServer(){
    try{
        await mongoose.connect(MONGO_URL);
        console.log("MongoDB connected successfully.");

        startBookingSchedular();
        console.log("Booking schedular started successfully.");

        app.listen(PORT, () => {
            console.log(`wanderStay server running on port ${PORT}`);
        });
    } catch(err) {
        console.error("Application startup failed:", err);
        process.exit(1);
    }
}

startServer();