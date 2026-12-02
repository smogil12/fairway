export type TimeWindow = "any" | "morning" | "afternoon" | "twilight";

export type SortKey = "price" | "time" | "distance";

export type Offer = {
  id: string;
  provider: string;
  course: string;
  club: string;
  city: string;
  region: string;
  holes: number | null;
  startTime: string;
  price: number;
  currency: string;
  distanceMiles: number | null;
  bookingUrl: string;
};

export type SearchResponse = {
  query: string;
  placeLabel: string | null;
  date: string;
  players: number;
  window: TimeWindow;
  providers: { name: string; status: "ok" | "error"; message?: string }[];
  offers: Offer[];
};
