import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { XrayClient } from '../xrayClient.js';
import { ok, fail } from './shared.js';

/**
 * Result-import tools (Xray REST). These create or update Test Executions in Xray —
 * i.e. they WRITE to shared Jira/Xray state. Confirm the target before running.
 */
export function registerImportTools(server: McpServer, client: XrayClient): void {
  server.registerTool(
    'import_execution_junit',
    {
      title: 'Import JUnit results',
      description:
        'Push JUnit XML test results into Xray, creating or updating a Test Execution. ' +
        'Point it at the JUnit XML your test runner produces (Playwright, Jest, JUnit, etc.). ' +
        'WRITES to Xray: creates/updates a Test Execution issue. Provide either xml or xmlPath.',
      inputSchema: {
        xml: z.string().optional().describe('JUnit XML content as a string.'),
        xmlPath: z.string().optional().describe('Path to a JUnit XML file (e.g. results.xml). Read if xml is omitted.'),
        projectKey: z.string().optional().describe('Jira project key (e.g. PROJ). Required when creating a new Test Execution.'),
        testPlanKey: z.string().optional().describe('Existing Test Plan key to associate the execution with.'),
        testExecKey: z.string().optional().describe('Existing Test Execution key to update instead of creating a new one.'),
      },
    },
    async ({ xml, xmlPath, projectKey, testPlanKey, testExecKey }) => {
      try {
        const content = xml ?? (xmlPath ? await readFile(xmlPath, 'utf8') : undefined);
        if (!content) return fail(new Error('Provide either `xml` or `xmlPath`.'));
        const result = await client.importJunit({ xml: content, projectKey, testPlanKey, testExecKey });
        return ok(result);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    'import_execution_xray',
    {
      title: 'Import Xray JSON results',
      description:
        'Push results using the native Xray JSON execution format, for cases JUnit cannot express ' +
        '(custom fields, evidence, step-level results). WRITES to Xray: creates/updates a Test Execution.',
      inputSchema: {
        execution: z
          .record(z.any())
          .describe('Xray JSON execution object (info + tests). See Xray "Import Execution Results - REST" docs.'),
      },
    },
    async ({ execution }) => {
      try {
        return ok(await client.importXrayJson(execution));
      } catch (err) {
        return fail(err);
      }
    },
  );
}
