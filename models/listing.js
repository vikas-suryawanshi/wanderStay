const mongoose=require("mongoose");
const Review = require("./review");
const { required } = require("joi");

const Schema=mongoose.Schema;

const listingSchema=new Schema({
    title:{
        type:String,
        required:true,
    },
    description:{
        type:String,
    },
    price:{
        type:Number,
        min:[0, "Price cannot be negative."],
    },
    image: {
        url:String,
        filename:String,
    },
    location:{
        type:String,
    },
    country:{
        type:String,
    },
    category:{
        type:String,
        enum:[
            "Trending",
            "Villa",
            "Rooms",
            "Castles",
            "Iconic Cities",
            "Beach",
            "Mountain City",
            "Camping"
        ]
    },
    reviews:[{
        type:Schema.Types.ObjectId,
        ref:"Review",
    }],
    owner:{
        type:Schema.Types.ObjectId,
        ref:"User",
        required:true,
    },
    geometry:{
        type: {
            type: String, // Don't do `{ location: { type: String } }`
            enum: ['Point'], // 'location.type' must be 'Point'
            required: true
        },
        coordinates: {
            type: [Number],
            required: true,
            validate:{
                validator: function(coordinates) {
                    return (
                        coordinates.length === 2 && coordinates[0] >= -180 && coordinates[0] <=180 && coordinates[1] >=-90 && coordinates[1] <= 90
                    );
                },
                message:"Invalid GeoJSON coordinates."
            }
        }
    },
},{timestamps:true});

listingSchema.post("findOneAndDelete",async(listing)=>{
    if(listing){
        await Review.deleteMany({_id:{$in: listing.reviews}});
    }
});

const Listing=mongoose.model("Listing",listingSchema);

module.exports=Listing;