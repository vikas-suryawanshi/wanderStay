
const paymentForm = document.getElementById("cashfree-payment-form");

if(paymentForm){
    const cashfree = Cashfree({
        mode:"sandbox"
    });

    paymentForm.addEventListener("submit",async (event) => {
        event.preventDefault();

        const payButton = paymentForm.querySelector("button");
        payButton.disabled = true;
        payButton.innerText = "Processing...";
        try{
            const response = await fetch(paymentForm.action, {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Accept": "application/json"
                },
                body: new URLSearchParams(new FormData(paymentForm))
            });
            console.log("Response Status:", response.status);
            console.log("Response URL:", response.url);
            const data = await response.json();
            if(!response.ok || !data.success) {
                throw new Error(data.message || "Unable to create payment order.");
            }
            await cashfree.checkout({
                paymentSessionId: data.paymentSessionId,
                redirectTarget: "_self"
            });
        } catch(error) {
            console.error("Payment Error:", error);
            alert(error.message || "Something went wrong. Please try again.");
            payButton.disabled = false;
            payButton.innerText = "Pay Now";
        }
    });
}