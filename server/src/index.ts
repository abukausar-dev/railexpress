import "dotenv/config";
import { createApp } from "./app.js";
import { getEnv } from "./config/env.js";

const env = getEnv();
const app = createApp();

app.listen(env.PORT, () => {
  console.log(`[RailExpress API] running at http://localhost:${env.PORT} (${env.NODE_ENV})`);
});
