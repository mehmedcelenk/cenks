import { initErrorTracking } from './app/error-tracking.ts';
import { registerLegacyHandlers } from './app/events.js';
import { startApp } from './app/bootstrap.js';

initErrorTracking();
registerLegacyHandlers();
startApp();

