const mongoose=require("mongoose");
const Schema=mongoose.Schema;

const reviewSchema = Schema({
    comment:{
        type:String,
        required:true,
        trim:true,
        minlength:1,
    },
    rating:{
        type:Number,
        required:true,
        min:1,
        max:5,
        validate:{
            validator: Number.isInteger,
            message: "Rating must be a whole number."
        }
    },
    created_At:{
        type:Date,
        default:Date.now(),
    },
    author:{
        type:Schema.Types.ObjectId,
        ref:"User",
        required:true,
    },
});

module.exports = mongoose.model("Review",reviewSchema);