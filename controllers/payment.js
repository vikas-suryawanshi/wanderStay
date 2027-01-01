const Booking = require("../models/booking.js");
const cashfree = require("../config/cashfree.js");
const { ref } = require("joi");
const Notification = require("../models/notification.js");
const ensureBookingNotifications = require("../utils/ensureBookingNotifications.js");
const ensureRefundNotifications = require("../utils/ensureRefundNotifications.js");

module.exports.createCashfreeOrder = async(req,res)=>{
    const {bookingId} = req.body;
    const booking = await Booking.findById(bookingId).populate("user").populate("listing");

    if(!booking){
        return res.status(404).json({
            success:false,
            message: "Booking not found."
        });
    }
    if(!booking.user){
        return res.status(400).json({
            success:false,
            message:"Booking user details are unavailable."
        })
    }

    if(booking.user._id.toString() !== req.user._id.toString()){
        return res.status(403).json({
            success:false,
            message:"You are not authorized to make this payment."
        });
    }
    if(booking.paymentStatus === "paid"){
        return res.status(409).json({
            success:false,
            message: "Payment is already completed."
        })
    }
    if(booking.status !== "pending"){
        return res.status(409).json({
            success: false,
            message:"This booking is not available for payment."
        });
    }
    if(booking.paymentExpiry && booking.paymentExpiry <= new Date()){
        return res.status(409).json({
            success:false,
            message:"Payment time has expired. Please create a new booking."
        });
    }
    const user = booking.user;
    if(!user.email || !user.phone || !user.fullName){
        return res.status(400).json({
            success:false,
            message:"Please complete your profile before payment."
        })
    }
    const amount = Number(booking.totalPrice);
    if(!Number.isFinite(amount) || amount<=0){
        return res.status(400).json({
            success:false,
            message: "Invalid payment amount."
        });
    }
    const paymentExpiry = booking.paymentExpiry || new Date(Date.now() + 15 * 60 * 1000);
    const orderId = `order_${booking._id}_${Date.now()}`;
    const request = {
        order_id : orderId,
        order_amount:Number(amount.toFixed(2)),
        order_currency:"INR",
        customer_details :{
            customer_id:booking.user._id.toString(),
            customer_name:booking.user.fullName,
            customer_email:booking.user.email,
            customer_phone:booking.user.phone,
        },
        order_expiry_time: new Date(Date.now() + 16 * 60 * 1000).toISOString(),
        order_meta:{
            return_url: `http://localhost:8080/payment/verify?order_id={order_id}`,
            notify_url: "https://sfdbpgnt-8080.inc1.devtunnels.ms/payment/webhook",
        },
    };
    let response;
    try{
        response = await cashfree.PGCreateOrder(request);
    }catch(error){
        console.error(
            "Cashfree Order Error:",
            error.response?.data || error.message
        );
        return res.status(502).json({
            success:false,
            message:"Unable to initiate payment. Please try again!",
        });
    };
    const cashfreeOrder = response.data;

    booking.cashfreeOrderId = cashfreeOrder.order_id;
    if(!Array.isArray(booking.cashfreeOrderIds)){
        booking.cashfreeOrderIds = [];
    }
    if(!booking.cashfreeOrderIds.includes(cashfreeOrder.order_id)){
        booking.cashfreeOrderIds.push(cashfreeOrder.order_id);
    }
    booking.paymentExpiry = paymentExpiry;
    await booking.save();
    res.json({
        success:true,
        paymentSessionId:cashfreeOrder.payment_session_id,
        orderId:cashfreeOrder.order_id,
    });
}

module.exports.verifyCashfreePayment = async(req,res) => {
    const { order_id } = req.query;

    if(!order_id) {
        req.flash("error", "Invalid payment order.");
        return res.redirect("/bookings");
    }

    const booking = await Booking.findOne({
        $or: [
            { cashfreeOrderId: order_id},
            { cashfreeOrderIds: order_id}
        ],
    }).populate({
        path:"listing",
        populate: { path: "owner"}
    });

    if(!booking) {
        req.flash("error", "Booking not found.");
        return res.redirect("/bookings");
    }
    if(!booking.user){
        req.flash("error","Booking user information is unavailable.");
        return res.redirect("/bookings");
    }
    if(booking.user.toString() !== req.user._id.toString()) {
        req.flash("error", "You are not authorized to verify this payment.");
        return res.redirect("/bookings");
    }
    try{
        if(booking.paymentStatus === "paid") {
            await ensureBookingNotifications(booking);
            return res.redirect(`/bookings/${booking._id}`);
        }

        const orderResponse = await cashfree.PGFetchOrder(order_id);
        const order = orderResponse.data;

        if(!order || !order.order_status || !Number.isFinite(Number(order.order_amount)) || Number(order.order_amount) <= 0|| !order.order_currency){
            throw new Error("Invalid Cashfree order resonse.");
        }

        if(order.order_status !== "PAID") {
            req.flash("error", "Payment is not completed yet. Please try again.");
            return res.redirect(`/bookings/${booking._id}`);
        }

        const paymentsResponse = await cashfree.PGOrderFetchPayments(order_id);

        if(!Array.isArray(paymentsResponse.data)){
            throw new Error("Invalid Cashfree payment response.");
        }

        const successfulPayment = paymentsResponse.data.find(
            payment => payment.payment_status === "SUCCESS"
        );
        
        if(!successfulPayment?.cf_payment_id) {
            req.flash("error", "Payment ID  could not be verified.");
            return res.redirect(`/bookings/${booking._id}`);
        }

        const expectedAmount = Math.round(Number(booking.totalPrice) * 100);
        const paidAmount = Math.round(Number(order.order_amount) * 100);
        const transactionAmount = Math.round(
            Number(successfulPayment.payment_amount)*100
        );
        if(
            expectedAmount !== paidAmount || expectedAmount!== transactionAmount ||
            order.order_currency !== "INR"
        ) {
            req.flash("error", "Payment amount verification failed.");
            return res.redirect(`/bookings/${booking._id}`);
        }

        const updatedBooking = await Booking.findOneAndUpdate(
            {
                _id: booking._id,
                status: "pending",
                paymentStatus: "pending"
            },
            {
                $set: {
                    paymentStatus: "paid",
                    status: "confirmed",
                    cashfreePaymentId: String(successfulPayment.cf_payment_id)
                }
            },
            { new: true }
        );

        if (!updatedBooking) {
            const latestBooking = await Booking.findById(booking._id);

            if (latestBooking?.paymentStatus === "paid") {
                await ensureBookingNotifications(booking);
                return res.redirect(`/bookings/${booking._id}`);
            }

            req.flash("error", "Booking is no longer eligible for confirmation.");
            return res.redirect(`/bookings/${booking._id}`);
        }
        await ensureBookingNotifications(booking);
        req.flash("success", "Payment successful! Your booking is confirmed.");
        return res.redirect(`/bookings/${booking._id}`);

    } catch(error) {
        console.error(
            "Cashfree Payment Verification Error:",
            error.response?.data || error.message
        );

        req.flash("error", "Unable to verify payment right now. Please try again.");
        return res.redirect(`/bookings/${booking._id}`);
    }
};


module.exports.cashfreeWebhook = async (req, res) => {
    const signature = req.headers["x-webhook-signature"];
    const timestamp = req.headers["x-webhook-timestamp"];

    if (!signature || !timestamp || !req.rawBody) {
        return res.status(400).send("Missing webhook data.");
    }
    try {
        const webhookEvent = cashfree.PGVerifyWebhookSignature(
            signature,
            req.rawBody,
            timestamp
        );

        console.log("Verified Cashfree Webhook:", webhookEvent);
        const event = webhookEvent.object;
        const eventType = event.type;
        const orderId = event.data?.order?.order_id;
        const paymentId = event.data?.payment?.cf_payment_id;
        const paymentStatus = event.data?.payment?.payment_status;
        const paymentAmount = event.data?.payment?.payment_amount;
        console.log("Event Type:", event.type);
        console.log("Event Data:", event.data);
        console.log("Payment Status:", paymentStatus);
        console.log("Payment Id:", paymentId);
        console.log("Paymnet Amount:", paymentAmount);

        // handle refund status
        if (eventType === "REFUND_STATUS_WEBHOOK" || eventType === "AUTO_REFUND_STATUS_WEBHOOK") {
            const refund = event.data?.refund;
            const refundId = refund?.refund_id;
            const refundOrderId = event.data?.order?.order_id;
            const refundStatus = refund?.refund_status?.toUpperCase();
            if (!refund || !refundId || !refundOrderId ||!["PENDING","SUCCESS","FAILED"].includes(refundStatus)) {
                return res.status(400).json({
                    received: false,
                    message: "Invalid refund webhook data."
                });
            }
            const updateFields = {
                cashfreeRefundStatus:refundStatus,
                cashfreeRefundLock:false,
                ...(refundStatus === "SUCCESS" && {paymentStatus:"refunded"}),
                ...(refundStatus === "FAILED" && {paymentStatus:"refund_pending"}),
            };
            const updateBooking = await Booking.findOneAndUpdate(
                {
                    cashfreeRefundOrderId:refundOrderId,
                    cashfreeRefundId:refundId,
                    cashfreeRefundStatus: { $ne: "SUCCESS"},
                },
                {
                    $set:updateFields,
                },
                {new:true},
            ).populate({
                path:"listing",
                populate:{ path: "owner"}
            })
            if(!updateBooking){
                console.log("Booking not found for refund:", refundId);
                return res.status(200).json({
                    received: true,
                    message: "Booking not found for refund."
                });
            }
            await ensureRefundNotifications(
                updateBooking,
                refundId,
                refundStatus,
            )
            return res.status(200).json({
                received: true,
                message: `Refund ${refundStatus.toLowerCase()} status processed.`
            });
        }

        if(
            eventType !== "PAYMENT_SUCCESS_WEBHOOK" || paymentStatus !== "SUCCESS"
        ){
            return res.status(200).json({
                success:true,
                message:"event ignored.",
            });
        }

        const booking =  await Booking.findOne(
            {
                $or: [
                {cashfreeOrderIds:orderId},
                {cashfreeOrderId:orderId},
                ]
            }
        ).populate({
            path:"listing",
            populate:{
                path:"owner",
            },
        });
        if(!booking){
            console.log("Booking not found for order id:",orderId);
            return res.status(200).json({
                received:true,
                message:"Booking not found.",
            });
        }
        const expectedAmount = Math.round(Number(booking.totalPrice) * 100);
        const receivedAmount = Math.round(Number(paymentAmount) * 100);

        if (
            !Number.isFinite(receivedAmount) ||
            expectedAmount !== receivedAmount
        ) {
            console.log("Payment amount mismatch!");

            return res.status(400).json({
                received: false,
                message: "Payment amount mismatch."
            });
        }
        if(booking.status === "cancelled" && booking.paymentStatus === "pending"){
            const refundBooking = await Booking.findOneAndUpdate(
                {
                    _id: booking._id,
                    status: "cancelled",
                    paymentStatus: "pending"
                },
                {
                    $set: {
                        paymentStatus: "refund_pending",
                        cashfreePaymentId: String(paymentId),
                        cashfreeRefundOrderId:orderId,
                    }
                },
                { new: true }
            );

            if(!refundBooking){
                return res.status(200).json({
                    received: true,
                    message: "Late payment already processed."
                });
            }

            console.log("Late payment detected. Refund required:", booking._id);

            return res.status(200).json({
                received: true,
                message: "Late payment recorded for refund."
            });
        }
        const updatedBooking = await Booking.findOneAndUpdate(
        {
            _id: booking._id,
            status: "pending",
            paymentStatus: "pending"
        },
        {
            $set: {
                paymentStatus: "paid",
                status: "confirmed",
                cashfreePaymentId: String(paymentId)
            }
        },
        { new: true }
        ).populate({
            path:"listing",
            populate:{
                path:"owner",
            },
        }).populate("user");

        if (!updatedBooking) {
            const latestBooking = await Booking.findById(booking._id).populate({
                path:"listing",
                populate:{path:"owner"},
            });
            if(latestBooking?.paymentStatus === "paid" && latestBooking?.status === "confirmed"){
                await ensureBookingNotifications(latestBooking);
                return res.status(200).json({
                    received:true,
                    message:"Booking already confirmed; notification checked."
                });
            }
            return res.status(200).json({
                received: true,
                message: "Booking already processed."
            });
        }
        await ensureBookingNotifications(updatedBooking);
        console.log("Booking confirmed succesfully:", updatedBooking._id);
        return res.status(200).json({
            success:true,
            message:"Booking confirmed and notifications created."
        })

    } catch (error) {
        console.error("Cashfree Webhook Error:", error);
        return res.status(400).send("Webhook processing failed.");
    }
};

module.exports.createCashfreeRefund = async(req,res)=>{
    const bookingId = req.params.id;
    const booking = await Booking.findById(bookingId).populate("listing");

    if(!booking){
        return res.status(404).json({
            success:false,
            message:"Booking not found."
        });
    }
    if(!booking.listing.owner.equals(req.user._id)){
        return res.status(403).json({
            success:false,
            message:"You are not authorized to initiate this refund."
        });
    }

    if(booking.paymentStatus !== "refund_pending"){
        return res.status(409).json({
            success:false,
            message:"This booking is not eligible for refund."
        });
    }

    const existingRefundStatus = booking.cashfreeRefundStatus?.toUpperCase();
    if(existingRefundStatus === "PENDING" || existingRefundStatus === "SUCCESS"){
        return res.status(409).json({
            success:false,
            message:"A refund has already been initiated for this booking."
        });
    }
    if(!booking.cashfreePaymentId || !booking.cashfreeRefundOrderId){
        return res.status(400).json({
            success:false,
            message:"Required refund details are missing!"
        });
    }

    const refundAmount = Number(booking.totalPrice);
    if(!Number.isFinite(refundAmount) || refundAmount <= 0){
        return res.status(400).json({
            success:false,
            message:"Invalid refund amount."
        });
    }
    // Atomic refund lock
    const refundId = existingRefundStatus === "FAILED"? `refund${booking._id}${Date.now()}`:booking.cashfreeRefundId || `refund${booking._id}`;

    const lockedBooking = await Booking.findOneAndUpdate(
        {
            _id:bookingId,
            paymentStatus:"refund_pending",
            cashfreeRefundLock:{ $ne : true},
            cashfreeRefundStatus: existingRefundStatus || null
        },
        {
            $set:{
                cashfreeRefundLock:true,
                cashfreeRefundId:refundId,
                cashfreeRefundStatus:"PENDING",
            }
        },
        {new:true}
    );

    if(!lockedBooking){
        return res.status(409).json({
            success:false,
            message:"Refund is already being processed."
        });
    }

    // Create Cashfree refund
    const refundRequest = {
        refund_amount:refundAmount,
        refund_id:refundId,
        refund_note:"SUCCESS",
        refund_speed:"STANDARD"
    };

    try{
        const refundResponse = await cashfree.PGOrderCreateRefund(
            lockedBooking.cashfreeRefundOrderId,
            refundRequest,
            null,
            null
        );
        const refundData = refundResponse.data;

        const finalRefundId = refundData.refund_id || refundId;
        const finalRefundStatus = String(
            refundData.refund_status || "PENDING"
        ).toUpperCase();

        lockedBooking.cashfreeRefundId = finalRefundId;
        lockedBooking.cashfreeRefundStatus = finalRefundStatus;
        lockedBooking.cashfreeRefundLock = false;

        if(finalRefundStatus === "SUCCESS"){
            lockedBooking.paymentStatus = "refunded";
        }else if(finalRefundStatus === "FAILED"){
            lockedBooking.paymentStatus = "refund_pending";
        }
        await lockedBooking.save();

        await ensureRefundNotifications(
            booking,
            finalRefundId,
            finalRefundStatus,
        )

        req.flash("success","Refund initiated successfully. Refund is being processed.");
        return res.redirect(`/host/bookings/${booking._id}`);
    }catch(error){
        console.error(
            "Cashfree Refund Error:",
            error.response?.data || error.message
        );

        // Release lock, but keep PENDING status to prevent duplicate refunds
        await Booking.updateOne(
            {
                _id:bookingId,
                cashfreeRefundId:refundId
            },
            {
                $set:{
                    cashfreeRefundLock:false,
                    cashfreeRefundStatus:"FAILED"
                },
            }
        );
        req.flash("error", "Unable to initiate refund. Please try again.");
        return res.redirect(`/host/bookings/${booking._id}`);
    }
};


module.exports.checkCashfreeRefundStatus = async(req,res)=>{
    const booking = await Booking.findById(req.params.id)
        .populate("listing");

    if(!booking){
        return res.status(404).json({
            success:false,
            message:"Booking not found."
        });
    }

    if(!booking.listing.owner.equals(req.user._id)){
        return res.status(403).json({
            success:false,
            message:"You are not authorized to check this refund."
        });
    }

    if(!booking.cashfreeRefundOrderId || !booking.cashfreeRefundId){
        return res.status(400).json({
            success:false,
            message:"Refund details are missing."
        });
    }

    try{
        const response = await cashfree.PGOrderFetchRefund(
            booking.cashfreeRefundOrderId,
            booking.cashfreeRefundId
        );

        const refundData = response.data;
        const refundStatus = String(
            refundData.refund_status
        ).toUpperCase();

        booking.cashfreeRefundStatus = refundStatus;
        booking.cashfreeRefundLock = false;

        if(refundStatus === "SUCCESS"){
            booking.paymentStatus = "refunded";
        }else if(refundStatus === "FAILED"){
            booking.paymentStatus = "refund_pending";
        }

        await booking.save();

        await ensureRefundNotifications(
            booking,
            booking.cashfreeRefundId,
            refundStatus,
        );

        return res.status(200).json({
            success:true,
            message:"Refund status fetched successfully.",
            refundStatus,
            paymentStatus:booking.paymentStatus,
            refundDetails:refundData
        });

    }catch(error){
        console.error(
            "Cashfree Refund Status Error:",
            error.response?.data || error.message
        );

        return res.status(502).json({
            success:false,
            message:"Unable to fetch refund status."
        });
    }
};