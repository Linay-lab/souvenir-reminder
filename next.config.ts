import type { NextConfig } from "next";

// 旅點 TRIPIN routes replaced the Travel Studio pages. Old links keep working:
// they forward to the matching new page (the old pages remain under /classic/*).
const tripQuery = [{ type: "query" as const, key: "tripId", value: "(?<id>[0-9a-fA-F-]{36})" }];

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/", has: tripQuery, destination: "/shopping?trip=:id", permanent: false },
      { source: "/dashboard-preview", has: tripQuery, destination: "/trips/:id", permanent: false },
      { source: "/dashboard-preview", destination: "/trips", permanent: false },
      { source: "/collections", destination: "/library", permanent: false },
      { source: "/itinerary", has: tripQuery, destination: "/plans?trip=:id", permanent: false },
      { source: "/itinerary", destination: "/plans", permanent: false },
    ];
  },
};

export default nextConfig;
