// One-click examples for the home page. Written for this project to show
// typical gaps; they are not real client messages.

export interface Sample {
  id: string;
  title: string;
  text: string;
}

export const SAMPLES: Sample[] = [
  {
    id: "vague-site",
    title: "Vague website",
    text: "Hi, we need a modern website for our bakery quickly. Something simple and clean, nothing fancy. Can you do it ASAP?",
  },
  {
    id: "clinic",
    title: "Clinic booking site",
    text:
      "Hello! I run a dental clinic in Pune. I want a 5 page website with Home, About, Services, Gallery and Contact pages. " +
      "Patients should be able to book appointments online and get SMS reminders. We will provide the photos and our logo, " +
      "but you should write the content. Budget is around ₹40,000 and we want it live by 15 January 2027. It must be mobile friendly and look premium.",
  },
  {
    id: "app",
    title: "Food delivery app",
    text:
      "Need an app like Swiggy for our town. Users should sign up, browse restaurants, add to cart and pay online with Razorpay. " +
      "Also order tracking and push notifications. Android first, maybe iOS later. Should be scalable and fast. Budget is tight, need it in 2 months.",
  },
  {
    id: "store",
    title: "Online store",
    text:
      "We sell handmade candles on Instagram and want an online store on Shopify with a product catalogue, cart, checkout and reviews. " +
      "We already have a domain. We have product photos. Launch before Diwali if possible. Two rounds of revisions please.",
  },
];
