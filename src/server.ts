import { createApp } from "./app.ts";
import { config, db } from "./config.ts";

const server = createApp().listen(config.port, () => {
  console.log(`Haushaltsplan: ${config.baseUrl.origin}`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => void db.end()));
}
