/**
 * Тексты сайта (английский). Структура должна совпадать со всеми остальными словарями:
 * это проверяет `npm test`. В строках можно использовать {name}, {city}, {phone}, {phoneExample},
 * {telegram}, {instagram} (значения из src/site.config.js).
 * ДЕМО-ТЕКСТ: цены, сроки, гарантии и условия оплаты подтвердите с клиентом (см. README, «Что подтвердить»).
 */
export default {
  meta: {
    title: "{name} | Dentist in {city}, TX, with a written price before treatment",
    description:
      "{name}, downtown {city}: check-ups, whitening, fillings, crowns and emergency visits. Build a preliminary estimate online; the exact price is agreed in writing before treatment.",
    ogTitle: "{name} | Dentist in {city}, TX",
    ogDescription: "Build your estimate online. The exact price is agreed in writing before we begin.",
    ogAlt: "{name}, dentist in {city}, TX",
  },

  ui: {
    skip: "Skip to content",
    homeAria: "{name}, back to top",
    primaryNav: "Primary",
    mobileNav: "Mobile",
    footerNav: "Footer",
    menuOpen: "Open menu",
    menuClose: "Close menu",
    callAria: "Call us: {phone}",
    whatsapp: "WhatsApp",
    whatsappAria: "Chat with us on WhatsApp",
    language: "Language",
    quickContact: "Quick contact",
    call: "Call",
    book: "Book",
  },

  nav: {
    estimate: "Prices",
    visit: "First visit",
    team: "Doctors",
    commitments: "Commitments",
    faq: "Questions",
    contact: "Booking",
  },

  hero: {
    kicker: "Family & cosmetic dentistry · downtown {city}",
    title: "Your price in writing, before we begin.",
    lead: "Check-ups, whitening, fillings, crowns and same-week emergency visits. See the starting prices for what you need now; after the exam you get the exact figure on paper, and it does not change in the chair.",
    cta: "Build my estimate",
    imgAlt: "A dentist at {name} explaining a treatment plan to a patient",
    specimenTitle: "Estimate",
    specimenNote: "Starting prices. The exact figure is agreed in writing after the exam.",
  },

  estimate: {
    kicker: "Estimate",
    title: "Build your estimate",
    lead: "Tick the treatments you are considering. The sheet lists each starting price and a total. It is preliminary: the exact amount is confirmed in writing after your exam, before any work starts.",
    legend: "Treatments",
    from: "from",
    sheetTitle: "Preliminary estimate",
    sheetEmpty: "Nothing selected yet. Tick a treatment to add it here.",
    total: "Total",
    note: "Starting prices in {currency}. The exact amount is agreed in writing after the exam.",
    book: "Book with this estimate",
    clear: "Clear",
    live: "{count}, total from {total}",
    liveEmpty: "No treatments selected",
    count: { one: "{n} treatment", few: "{n} treatments", many: "{n} treatments", other: "{n} treatments" },
  },

  services: {
    items: {
      exam: { title: "Exam & Cleaning", desc: "Full exam, digital X-rays and a professional cleaning, with a plan for anything we find." },
      whitening: { title: "Teeth Whitening", desc: "In-office whitening in one visit, with a gentler option for sensitive teeth." },
      fillings: { title: "Tooth-Colored Fillings", desc: "Composite fillings that restore the tooth and match its shade." },
      crowns: { title: "Crowns", desc: "Porcelain crowns for cracked or heavily filled teeth, matched to your shade." },
      aligners: { title: "Clear Aligners", desc: "Removable aligners with a free consultation and a 3D preview." },
      emergency: { title: "Emergency Visit", desc: "Toothache, chipped or broken tooth. Slots are kept open every day." },
    },
  },

  visit: {
    kicker: "First visit",
    title: "Sixty minutes, in this order",
    lead: "The hour is reserved for you, so the appointment starts on time and nobody rushes.",
    steps: [
      { time: "0–10 min", title: "Conversation", text: "What bothers you, what you want to change, and what treatment you have had before." },
      { time: "10–25 min", title: "Exam and digital X-rays", text: "We go through every tooth and show you the images on screen as we look at them." },
      { time: "25–45 min", title: "Cleaning", text: "A professional cleaning, unless we agree that something more urgent comes first." },
      { time: "45–60 min", title: "Plan and written estimate", text: "Options in order of priority, what can wait, and the exact price of each step on paper." },
    ],
    photoAlt: "{name}: {step}",
  },

  team: {
    kicker: "People",
    title: "Who will treat you",
    photoAlt: "Portrait of {person}",
  },

  commitments: {
    kicker: "Commitments",
    title: "What we put in writing",
    lead: "Plain terms, no small print.",
    items: [
      { title: "Price", text: "The figure on your written estimate is the figure you pay. If the plan has to change during treatment, we stop and agree the new price with you first." },
      { title: "Guarantee", text: "Fillings and crowns are guaranteed for two years under normal use. If one fails, we redo it at no charge." },
      { title: "Timing", text: "New patients are usually seen within five working days. Time for urgent cases is held every day." },
      { title: "Payment", text: "Card or cash after each visit. For plans over $1,000 we offer monthly payments; the terms are explained before you decide." },
    ],
  },

  reviews: { kicker: "Reviews", title: "What patients wrote", source: "on {source}" },

  faq: {
    kicker: "Questions",
    title: "Short answers",
    items: [
      { q: "How much does a first visit cost?", a: "Exam, X-rays and cleaning start at $99. If something needs treatment, you get a written estimate before we do anything." },
      { q: "Do you accept dental insurance?", a: "We work with most major PPO plans. Send your plan details when you book and we will tell you what to expect before the visit." },
      { q: "What if I have a dental emergency?", a: "Call as early in the day as you can; we aim to see you the same day. Outside office hours, write on WhatsApp and we reply first thing." },
      { q: "Is whitening safe for sensitive teeth?", a: "Usually, yes. We check your teeth and gums first and use a gentler formula if you are prone to sensitivity." },
      { q: "Can I spread the cost of larger treatment?", a: "Yes, for plans such as crowns or aligners. We explain the terms at the consultation, with no obligation to proceed." },
    ],
  },

  contact: {
    kicker: "Booking",
    title: "Book a visit",
    lead: "Leave your number and we will call back within one working day to find a time. Your estimate comes with the request.",
    phone: "Phone",
    whatsapp: "WhatsApp",
    whatsappLink: "Message us on WhatsApp",
    social: "Telegram / Instagram",
    address: "Address",
    hours: "Hours",
    mapOpen: "Open in Google Maps",
    telegramLabel: "Telegram @{telegram}",
    instagramLabel: "Instagram @{instagram}",
  },

  form: {
    title: "Request a call back",
    lead: "Name and phone are enough.",
    name: "Your name",
    namePlaceholder: "Jane Doe",
    phone: "Phone",
    services: "Treatments",
    servicesHint: "Taken from your estimate. Change anything here.",
    optional: "(optional)",
    notes: "Notes",
    notesPlaceholder: "Preferred time, insurance, anything we should know",
    consentPre: "By sending this form you agree to our",
    submit: "Send request",
    sending: "Sending…",
    success: "Thank you, {firstName}! We received your request and will call you back within one working day.",
    successAnon: "Thank you! We received your request and will call you back within one working day.",
    errorName: "Please enter your name (at least 2 characters).",
    errorPhone: "Please enter the full phone number, e.g. {phoneExample}.",
    errorSend: "Sorry, we couldn't send your request. Please call or message us directly:",
    errorRate: "Too many requests in a row. Please try again in a few minutes, or contact us directly:",
    errorOffline: "It looks like you're offline. Please check your connection, or contact us directly:",
  },

  lead: {
    title: "New website lead",
    name: "Name",
    phone: "Phone",
    estimate: "Estimate (preliminary)",
    from: "from",
    total: "Total",
    noServices: "Services: not chosen yet",
    notes: "Notes",
    language: "Site language",
  },

  status: {
    open: "Open now · until {time}",
    closedToday: "Closed · opens today at {time}",
    closedTomorrow: "Closed · opens tomorrow at {time}",
    closed: "Closed · opens {day} at {time}",
    closedAlways: "Closed",
  },
  hours: { closed: "Closed" },
  days: {
    short: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    long: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  },

  privacy: {
    title: "Privacy Policy",
    close: "Close",
    closeAria: "Close privacy policy",
    intro: "This policy explains what personal information {name} collects through this website and how we use it.",
    sections: [
      { h: "What we collect", p: "The name, phone number, selected treatments and notes you enter in the booking form. We do not collect payment details or health records through this website." },
      { h: "How we use it", p: "Only to contact you about your request and to schedule your visit. We do not sell your information or use it for unrelated marketing." },
      { h: "Who sees it", p: "Your request is delivered to our team through a private messaging channel. We share information with third parties only when required by law." },
      { h: "How long we keep it", p: "We keep requests only as long as needed to respond and schedule care, then delete them." },
      { h: "Your choices", p: "You can ask us to correct or delete your information at any time by calling {phone} or writing to us on WhatsApp." },
    ],
  },

  footer: { rights: "All rights reserved.", privacy: "Privacy Policy", cookies: "Cookie settings" },

  consent: {
    aria: "Cookie consent",
    text: "We would like to use analytics cookies to understand how the site is used. They stay off unless you accept.",
    accept: "Accept",
    decline: "Decline",
  },

  langNames: { en: "English", ru: "Русский", kk: "Қазақша" },
};
