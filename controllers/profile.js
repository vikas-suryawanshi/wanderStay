const User = require("../models/user");

module.exports.profile = async(req,res)=>{
    const user = req.user;
    res.render("profiles/profile.ejs",{user});
}

module.exports.editProfile = async(req,res)=>{
    const user = req.user;
    res.render("profiles/edit.ejs",{user});
}

module.exports.updateProfile = async (req, res) => {
    const {
        fullName,
        email,
        location,
        phone,
        bio,
        dateOfBirth,
        gender
    } = req.body;

    const normalizedFullName = typeof fullName === "string" ? fullName.trim():"";
    const normalizedEmail = typeof email === "string" ? email.trim():"";
    const normalizedPhone = typeof phone === "string" ? phone.trim():"";
    const normalizedLocation = typeof location === "string" ? location.trim(): "";
    const normalizedBio = typeof bio === "string" ? bio.trim(): "";

    if(!normalizedFullName || !normalizedEmail){
        req.flash("error","Full name and email are required.");
        return res.redirect("/profile/edit");
    }

    let newData = {
        fullName: normalizedFullName,
        email: normalizedEmail,
    };

    let unsetData = {};

    if (normalizedPhone) {
        newData.phone = normalizedPhone;
    }else{
        unsetData.phone = 1;
    };

    if (normalizedLocation) {
        newData.location = normalizedLocation;
    }else{
        unsetData.location = 1;
    };

    if (normalizedBio) {
        newData.bio = normalizedBio;
    }else{
        unsetData.bio = 1;
    };

    if (dateOfBirth) {
        newData.dateOfBirth = dateOfBirth;
    }else{
        unsetData.dateOfBirth = 1;
    };

    if (gender) {
        newData.gender = gender;
    }else{
        unsetData.gender = 1;
    };
    if (req.file) {
        newData.image = {
            url: req.file.path,
            filename: req.file.filename
        };
    };

    let updateProfile = await User.findByIdAndUpdate(
        req.user._id,
        {
            $set: newData,
            $unset: unsetData
        },
        { runValidators: true, new: true }
    );

    if (!updateProfile) {
        req.flash("error", "User not found!");
        return res.redirect("/listings");
    }

    req.flash("success", "Profile updated successfully!");
    res.redirect("/profile");
};