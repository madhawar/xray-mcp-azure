#!/usr/bin/env node
/**
 * Standalone auth smoke test — verifies credentials resolve (Key Vault or env) and obtain a token.
 * Run: npm run auth-check
 * Prints only success/failure; never logs the credentials or the token.
 */
import { XrayClient } from './xrayClient.js';
import { loadCredentials } from './config.js';

async function main(): Promise<void> {
  const credentials = await loadCredentials();
  const client = new XrayClient(credentials);
  const token = await client.authenticate();
  console.log(`OK: authenticated with Xray Cloud (token length ${token.length}).`);
}

main().catch((err) => {
  console.error('FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
