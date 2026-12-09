// Lets tests import app modules that use extensionless relative imports, as the app's bundler allows
import { register } from 'node:module';
register('./resolveHook.mjs', import.meta.url);
