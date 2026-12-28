import { defineConfig } from 'vitest/config';

/** `npm run balance`: prints how often scripted players board at each door. */
export default defineConfig({ test: { include: ['tests/balance.report.ts'] } });
