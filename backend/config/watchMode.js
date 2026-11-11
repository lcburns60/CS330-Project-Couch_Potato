import "../config/env.js";

import { WatchmodeClient } from "@watchmode/api-client";

const client = new WatchmodeClient({
  apiKey: process.env.WATCHMODE_API_KEY
});

// Breaking Bad's Watchmode ID, used as a test example.
const titleId = 3173903;

const result = await client.title.getSources(titleId, {
  regions: "US"
});

if (!result.response.ok) {
  throw new Error(
    `Watchmode request failed: HTTP ${result.response.status}`
  );
}

console.log(JSON.stringify(result.data, null, 2));