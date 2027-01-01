const Notification = require("../models/notification");
module.exports = async (booking) => {
    const bookingId = booking._id;

    const guestId = booking.user?._id || booking.user;
    if(!guestId){
        throw new Error("Booking guest information is unavailable.")
    };
    const hostId = booking.listing?.owner?._id || booking.listing?.owner;

    const notifications = [
        {
            recipient: guestId,
            type: "booking",
            message: "Your payment was successful and your booking is confirmed.",
            link: `/bookings/${bookingId}`,
            dedupeKey: `booking:${bookingId}:guest`
        }
    ];

    if (hostId) {
        notifications.push({
            recipient: hostId,
            type: "booking",
            message: "A guest has successfully completed payment for a booking.",
            link: `/host/bookings/${bookingId}`,
            dedupeKey: `booking:${bookingId}:host`
        });
    }

    for (const notification of notifications) {
        // Preserve an existing notification created before this fix.
        const existing = await Notification.findOne({
            recipient: notification.recipient,
            type: notification.type,
            link: notification.link
        });

        if (existing) {
            continue;
        }

        try {
            await Notification.updateOne(
                { dedupeKey: notification.dedupeKey },
                { $setOnInsert: notification },
                { upsert: true }
            );
        } catch (error) {
            // Another request may have created the same notification first.
            if (error.code !== 11000) {
                throw error;
            }
        }
    }
};