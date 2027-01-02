const Joi = require("joi");

module.exports.listingSchema=Joi.object({
    listing: Joi.object({
        title: Joi.string().trim().required(),
        description: Joi.string().trim().required(),
        location: Joi.string().trim().required(),
        country: Joi.string().trim().required(),
        price: Joi.number().required().min(0),
        image: Joi.string().allow("",null),
        category: Joi.string().valid(
            "Trending",
            "Villa",
            "Rooms",
            "Castles",
            "Iconic Cities",
            "Beach",
            "Mountain City",
            "Camping"
        ).required(),
    }).required(),
});

module.exports.reviewSchema=Joi.object({
    review:Joi.object({
        rating:Joi.number().integer().min(1).max(5).required(),
        comment:Joi.string().trim().min(1).required(),
    }).required(),
})