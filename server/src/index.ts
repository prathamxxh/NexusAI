import { createApp } from "./app";
import { startCleanup } from "./services/cleanup";
import { startWorker } from "./services/ingestion";
const port = Number(process.env.PORT || 4000);
createApp().listen(port, () => console.log(`API on http://localhost:${port}`));
startCleanup();
startWorker();
