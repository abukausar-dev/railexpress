import type { FeaturedCorridor, StationOption } from "@/types/railway";

export const BANGLADESH_STATIONS: StationOption[] = [
  { code: "DAC", name: "Dhaka Kamalapur", city: "Dhaka", division: "Dhaka" },
  { code: "BB", name: "Brahmanbaria", city: "Brahmanbaria", division: "Chattogram" },
  { code: "CML", name: "Cumilla", city: "Cumilla", division: "Chattogram" },
  { code: "CGP", name: "Chattogram", city: "Chattogram", division: "Chattogram" },
  { code: "CXB", name: "Cox's Bazar Iconic", city: "Cox's Bazar", division: "Chattogram" },
  { code: "SYL", name: "Sylhet", city: "Sylhet", division: "Sylhet" },
  { code: "RAJ", name: "Rajshahi", city: "Rajshahi", division: "Rajshahi" },
  { code: "KHL", name: "Khulna", city: "Khulna", division: "Khulna" },
];

export const FEATURED_CORRIDORS: FeaturedCorridor[] = [
  {
    id: "suborno-express",
    trainNumber: "701",
    trainName: "Suborno Express",
    fromCode: "DAC",
    toCode: "CGP",
    durationLabel: "5h 15m",
    startingFareBDT: 420,
    classes: ["AC_BERTH", "AC_CHAIR", "FIRST_CHAIR", "SHOVAN_CHAIR"],
    stops: [
      { stopIndex: 0, code: "DAC", name: "Dhaka Kamalapur", timeOffsetLabel: "07:00" },
      { stopIndex: 1, code: "BB", name: "Brahmanbaria", timeOffsetLabel: "08:50" },
      { stopIndex: 2, code: "CML", name: "Cumilla", timeOffsetLabel: "09:55" },
      { stopIndex: 3, code: "CGP", name: "Chattogram", timeOffsetLabel: "12:15" },
    ],
  },
  {
    id: "coxs-bazar-express",
    trainNumber: "814",
    trainName: "Cox's Bazar Express",
    fromCode: "DAC",
    toCode: "CXB",
    durationLabel: "8h 40m",
    startingFareBDT: 695,
    classes: ["AC_BERTH", "AC_CHAIR", "SHOVAN_CHAIR"],
    stops: [
      { stopIndex: 0, code: "DAC", name: "Dhaka Kamalapur", timeOffsetLabel: "22:30" },
      { stopIndex: 1, code: "CGP", name: "Chattogram", timeOffsetLabel: "04:15" },
      { stopIndex: 2, code: "CXB", name: "Cox's Bazar Iconic", timeOffsetLabel: "07:10" },
    ],
  },
  {
    id: "parabat-express",
    trainNumber: "709",
    trainName: "Parabat Express",
    fromCode: "DAC",
    toCode: "SYL",
    durationLabel: "6h 30m",
    startingFareBDT: 375,
    classes: ["AC_BERTH", "AC_CHAIR", "FIRST_CHAIR", "SHOVAN_CHAIR"],
    stops: [
      { stopIndex: 0, code: "DAC", name: "Dhaka Kamalapur", timeOffsetLabel: "06:20" },
      { stopIndex: 1, code: "BB", name: "Brahmanbaria", timeOffsetLabel: "08:15" },
      { stopIndex: 2, code: "SYL", name: "Sylhet", timeOffsetLabel: "12:50" },
    ],
  },
];
