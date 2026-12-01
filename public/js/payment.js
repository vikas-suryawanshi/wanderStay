const { Cashfree } = require("cashfree-pg");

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
            const response = await fetch(paymentForm.ariaDescription, {
                method: "post",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                body: new URLSearchParams(new FormData(paymentForm))
            });
            
        }
    })
}