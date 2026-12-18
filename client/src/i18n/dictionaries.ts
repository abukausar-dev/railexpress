export type Locale = "en" | "bn";

export interface UiDictionary {
  brandSubtitle: string;
  steps: {
    search: string;
    seats: string;
    checkout: string;
    ticket: string;
  };
  nav: {
    searchTrains: string;
    corridors: string;
    coachClasses: string;
    standards: string;
    pnrLookup: string;
    dashboard: string;
    adminDashboard: string;
    myBookings: string;
    profile: string;
    admin: string;
    signOut: string;
    signIn: string;
    createAccount: string;
    checkingSession: string;
    light: string;
    dark: string;
  };
  bookings: {
    title: string;
    subtitle: string;
    bookAnother: string;
    upcoming: string;
    past: string;
    cancelled: string;
    viewTicket: string;
    partialCancel: string;
    reschedule: string;
    cancelBooking: string;
    cancelClosed: string;
    noBookings: string;
    partialCancelTitle: string;
    partialCancelSubtitle: string;
    confirmPartialCancel: string;
    rescheduleTitle: string;
    rescheduleSubtitle: string;
    selectNewDate: string;
    selectNewTrain: string;
    selectReplacementSeats: string;
    confirmReschedule: string;
  };
}

export const DICTIONARIES: Record<Locale, UiDictionary> = {
  en: {
    brandSubtitle: "Bangladesh Intercity",
    steps: {
      search: "Search",
      seats: "Select Seats",
      checkout: "Passenger & Pay",
      ticket: "E-Ticket",
    },
    nav: {
      searchTrains: "Search Trains",
      corridors: "Corridors",
      coachClasses: "Coach Classes",
      standards: "Standards",
      pnrLookup: "PNR Lookup",
      dashboard: "Dashboard",
      adminDashboard: "Admin Dashboard",
      myBookings: "My Bookings",
      profile: "Profile & Settings",
      admin: "Admin",
      signOut: "Sign Out",
      signIn: "Sign In",
      createAccount: "Create Account",
      checkingSession: "Checking session...",
      light: "Light",
      dark: "Dark",
    },
    bookings: {
      title: "My Bookings",
      subtitle:
        "View e-tickets, cancel individual seats, reschedule journeys, or cancel PNRs up to 2 hours before boarding.",
      bookAnother: "Book Another Train",
      upcoming: "Upcoming",
      past: "Past",
      cancelled: "Cancelled",
      viewTicket: "View QR Ticket",
      partialCancel: "Partial Cancel",
      reschedule: "Reschedule",
      cancelBooking: "Cancel Full PNR",
      cancelClosed: "Modification closed (< 2h)",
      noBookings: "No bookings in this tab yet.",
      partialCancelTitle: "Cancel Selected Seats",
      partialCancelSubtitle:
        "Choose the seats you want to release. Remaining seats stay confirmed on your PNR.",
      confirmPartialCancel: "Confirm Seat Cancellation",
      rescheduleTitle: "Reschedule Journey",
      rescheduleSubtitle:
        "Pick a new journey date, train, and matching seat count on the same corridor.",
      selectNewDate: "New Journey Date",
      selectNewTrain: "Available Trains",
      selectReplacementSeats: "Select Replacement Seats",
      confirmReschedule: "Confirm Reschedule",
    },
  },
  bn: {
    brandSubtitle: "বাংলাদেশ আন্তঃনগর",
    steps: {
      search: "ট্রেন খুঁজুন",
      seats: "সিট নির্বাচন",
      checkout: "যাত্রী ও পেমেন্ট",
      ticket: "ই-টিকিট",
    },
    nav: {
      searchTrains: "ট্রেন খুঁজুন",
      corridors: "রুটসমূহ",
      coachClasses: "কোচের শ্রেণি",
      standards: "নিয়মাবলী",
      pnrLookup: "পিএনআর যাচাই",
      dashboard: "ড্যাশবোর্ড",
      adminDashboard: "অ্যাডমিন ড্যাশবোর্ড",
      myBookings: "আমার টিকিট",
      profile: "প্রোফাইল ও সেটিংস",
      admin: "অ্যাডমিন",
      signOut: "লগআউট",
      signIn: "লগইন",
      createAccount: "অ্যাকাউন্ট খুলুন",
      checkingSession: "সেশন যাচাই হচ্ছে...",
      light: "লাইট",
      dark: "ডার্ক",
    },
    bookings: {
      title: "আমার বুকিংসমূহ",
      subtitle:
        "ই-টিকিট দেখুন, আংশিক সিট বাতিল করুন, যাত্রার তারিখ পরিবর্তন করুন অথবা ছাড়ার ২ ঘণ্টা আগে পিএনআর বাতিল করুন।",
      bookAnother: "নতুন টিকিট কাটুন",
      upcoming: "আসন্ন যাত্রা",
      past: "সম্পন্ন যাত্রা",
      cancelled: "বাতিলকৃত",
      viewTicket: "কিউআর টিকিট দেখুন",
      partialCancel: "আংশিক বাতিল",
      reschedule: "তারিখ পরিবর্তন",
      cancelBooking: "সম্পূর্ণ বাতিল",
      cancelClosed: "পরিবর্তনের সময় শেষ (< ২ ঘণ্টা)",
      noBookings: "এই বিভাগে কোনো বুকিং নেই।",
      partialCancelTitle: "নির্বাচিত সিট বাতিল করুন",
      partialCancelSubtitle:
        "যে সিটগুলো বাতিল করতে চান তা নির্বাচন করুন। বাকি সিটগুলো আপনার পিএনআর-এ বহাল থাকবে।",
      confirmPartialCancel: "সিট বাতিল নিশ্চিত করুন",
      rescheduleTitle: "যাত্রার তারিখ ও ট্রেন পরিবর্তন",
      rescheduleSubtitle:
        "একই রুটে নতুন তারিখ, ট্রেন এবং সমান সংখ্যক নতুন সিট নির্বাচন করুন।",
      selectNewDate: "নতুন যাত্রার তারিখ",
      selectNewTrain: "উপলব্ধ ট্রেনসমূহ",
      selectReplacementSeats: "বিকল্প সিট নির্বাচন করুন",
      confirmReschedule: "পরিবর্তন নিশ্চিত করুন",
    },
  },
};

export function getDictionary(locale: Locale): UiDictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES.en;
}
