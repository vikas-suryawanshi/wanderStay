const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const bookingSchema = new Schema({
    user:{
        type:Schema.Types.ObjectId,
        ref:"User",
        required:true,
    },

    listing:{
        type:Schema.Types.ObjectId,
        ref:"Listing",
        required:true,
    },

    checkIn:{
        type:Date,
        required:true,
    },

    checkOut:{
        type:Date,
        required:true,
        validate: {
            validator: function (value){
                return !this.checkIn || value > this.checkIn;
            },
            message:"Check-out date must be after check-in date.",
        },
    },

    guests:{
        type:Number,
        required:true,
        min:1,
        validate:{
            validator: Number.isInteger,
            message:"Number of guests must be whole number."
        }
    },

    totalPrice:{
        type:Number,
        required:true,
        min:0,
    },

    status:{
        type:String,
        enum:["pending","confirmed","cancelled","completed"],
        default:"pending",
    },
    paymentStatus:{
        type:String,
        enum:["pending","paid","failed","refund_pending","refunded"],
        default:"pending",
    },
    cashfreeOrderId:{
        type:String,
        default:null,
    },
    cashfreeOrderIds:{
        type:[String],
        default:[],
    },
    cashfreePaymentId:{
        type:String,
        default:null,
    },
    cashfreeRefundId:{
        type:String,
        default:null,
    },
    cashfreeRefundOrderId:{
        type:String,
        default:null,
    },
    cashfreeRefundStatus: {
        type: String,
        default: null
    },
    cashfreeRefundLock:{
        type:Boolean,
        default:false,
    },
    paymentExpiry:{
        type:Date,
        default:null,
    },

},{timestamps:true});

bookingSchema.index(
    {cashfreePaymentId:1},
    {
        unique:true,
        partialFilterExpression:{
            cashfreePaymentId: {$type:"string"}
        }
    }
);
const Booking = mongoose.model("Booking",bookingSchema);

module.exports = Booking;