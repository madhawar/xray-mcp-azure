#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { XrayClient } from './xrayClient.js';
import { loadCredentials } from './config.js';
import { registerImportTools } from './tools/imports.js';
import { registerTestTools } from './tools/tests.js';
import { registerExecutionTools } from './tools/executions.js';
import { registerTestSetTools } from './tools/testsets.js';

async function main(): Promise<void> {
  // Resolve credentials from Azure Key Vault (or direct env vars) — fail fast if unavailable.
  const credentials = await loadCredentials();
  const client = new XrayClient(credentials);

  const server = new McpServer({ name: 'xray', version: '0.1.0' });
  registerImportTools(server, client);
  registerTestTools(server, client);
  registerExecutionTools(server, client);
  registerTestSetTools(server, client);

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // NB: never write to stdout — it is the MCP protocol channel. Diagnostics go to stderr.
  console.error('[xray-mcp] server started.');
}

main().catch((err) => {
  console.error('[xray-mcp] fatal:', err instanceof Error ? err.message : err);
  process.exit(1);
});
