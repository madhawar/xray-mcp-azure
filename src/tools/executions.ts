import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { XrayClient } from '../xrayClient.js';
import { ok, fail } from './shared.js';

/** Test Execution tools (Xray GraphQL): query, create, and add tests to executions. */
export function registerExecutionTools(server: McpServer, client: XrayClient): void {
  // ---- get_test_executions (read) ----
  server.registerTool(
    'get_test_executions',
    {
      title: 'Get Xray test executions',
      description:
        'Query Xray Test Executions by JQL (read-only). Returns key, summary and contained test count.',
      inputSchema: {
        jql: z.string().describe("JQL selecting Test Execution issues, e.g. \"project = PROJ AND issuetype = 'Test Execution'\"."),
        limit: z.number().int().min(1).max(100).default(50).describe('Max executions to return (1-100).'),
        start: z.number().int().min(0).default(0).describe('Offset for pagination.'),
      },
    },
    async ({ jql, limit, start }) => {
      try {
        const data = await client.graphql<{ getTestExecutions: unknown }>(
          `query GetTestExecutions($jql: String!, $limit: Int!, $start: Int!) {
            getTestExecutions(jql: $jql, limit: $limit, start: $start) {
              total
              start
              limit
              results {
                issueId
                tests(limit: 100) { total }
                jira(fields: ["key", "summary"])
              }
            }
          }`,
          { jql, limit, start },
        );
        return ok(data.getTestExecutions);
      } catch (err) {
        return fail(err);
      }
    },
  );

  // ---- create_test_execution (write) ----
  server.registerTool(
    'create_test_execution',
    {
      title: 'Create Xray test execution',
      description:
        'Create a new Test Execution issue, optionally seeded with Test issue ids. WRITES to Jira/Xray.',
      inputSchema: {
        projectKey: z.string().describe('Jira project key, e.g. PROJ.'),
        summary: z.string().describe('Test Execution summary/title.'),
        description: z.string().optional().describe('Optional Jira description.'),
        testIssueIds: z
          .array(z.string())
          .optional()
          .describe('Internal Xray issueIds of Tests to include (from get_tests).'),
      },
    },
    async ({ projectKey, summary, description, testIssueIds }) => {
      try {
        const jiraFields: Record<string, unknown> = { summary, project: { key: projectKey } };
        if (description) jiraFields.description = description;
        const data = await client.graphql<{ createTestExecution: unknown }>(
          `mutation CreateTestExecution($testIssueIds: [String], $jira: JSON!) {
            createTestExecution(testIssueIds: $testIssueIds, jira: { fields: $jira }) {
              testExecution { issueId jira(fields: ["key", "summary"]) }
              warnings
              createdTestEnvironments
            }
          }`,
          { testIssueIds, jira: jiraFields },
        );
        return ok(data.createTestExecution);
      } catch (err) {
        return fail(err);
      }
    },
  );

  // ---- add_tests_to_execution (write) ----
  server.registerTool(
    'add_tests_to_execution',
    {
      title: 'Add tests to execution',
      description: 'Add Test issues to an existing Test Execution. WRITES to Jira/Xray.',
      inputSchema: {
        executionIssueId: z.string().describe('Internal Xray issueId of the Test Execution.'),
        testIssueIds: z.array(z.string()).min(1).describe('Internal Xray issueIds of Tests to add.'),
      },
    },
    async ({ executionIssueId, testIssueIds }) => {
      try {
        const data = await client.graphql<{ addTestsToTestExecution: unknown }>(
          `mutation AddTests($issueId: String!, $testIssueIds: [String]!) {
            addTestsToTestExecution(issueId: $issueId, testIssueIds: $testIssueIds) {
              addedTests
              warning
            }
          }`,
          { issueId: executionIssueId, testIssueIds },
        );
        return ok(data.addTestsToTestExecution);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
