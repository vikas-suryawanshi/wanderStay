const Notification = require("../models/notification");
const ensureRefundNotifications = async (booking, refundId, refundStatus) => {
    const status = String(refundStatus).toUpperCase();

    const messages = {
        PENDING: "Your booking refund has been initiated and is being processed.",
        SUCCESS: "Your booking refund has been completed successfully.",
        FAILED: "Your booking refund could not be processed. Please contact support."
    };

    if (!messages[status]) return;
    if(!refundId || typeof refundId !== "string"){
        throw new Error("Valid refund ID is required for notifications.");
    }

    const bookingId = booking._id;
    const guestId = booking.user?._id || booking.user;
    const hostId = booking.listing?.owner?._id || booking.listing?.owner;
    if(!guestId){
        throw new Error("Booking guest information is unavailable.");
    }

    const notifications = [
        {
            recipient: guestId,
            type: "booking_update",
            message: messages[status],
            link: `/bookings/${bookingId}`,
            dedupeKey: `refund:${bookingId}:${refundId}:${status}:guest`
        }
    ];

    if (hostId) {
        notifications.push({
            recipient: hostId,
            type: "booking_update",
            message: `Refund status for booking ${bookingId}: ${status}.`,
            link: `/host/bookings/${bookingId}`,
            dedupeKey: `refund:${bookingId}:${refundId}:${status}:host`
        });
    }

    for (const notification of notifications) {
        try {
            await Notification.updateOne(
                { dedupeKey: notification.dedupeKey },
                { $setOnInsert: notification },
                { upsert: true }
            );
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
};
module.exports = ensureRefundNotifications;