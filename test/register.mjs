// Preloaded with `node --import` so the built server uses the offline discord.js stub.
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);
