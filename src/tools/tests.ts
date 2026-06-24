import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { XrayClient } from '../xrayClient.js';
import { ok, fail } from './shared.js';

/** Test-entity tools (Xray GraphQL): query, create, and update Test issues. */
export function registerTestTools(server: McpServer, client: XrayClient): void {
  // ---- get_tests (read) ----
  server.registerTool(
    'get_tests',
    {
      title: 'Get Xray tests',
      description:
        'Query Xray Tests by JQL (read-only). Returns issue key, summary, test type and steps. ' +
        'Example jql: \'project = PROJ AND issuetype = Test\'.',
      inputSchema: {
        jql: z.string().describe("JQL selecting Test issues, e.g. \"project = PROJ AND key = PROJ-123\"."),
        limit: z.number().int().min(1).max(100).default(50).describe('Max tests to return (1-100).'),
        start: z.number().int().min(0).default(0).describe('Offset for pagination.'),
      },
    },
    async ({ jql, limit, start }) => {
      try {
        const data = await client.graphql<{ getTests: unknown }>(
          `query GetTests($jql: String!, $limit: Int!, $start: Int!) {
            getTests(jql: $jql, limit: $limit, start: $start) {
              total
              start
              limit
              results {
                issueId
                testType { name kind }
                steps { id action data result }
                jira(fields: ["key", "summary"])
              }
            }
          }`,
          { jql, limit, start },
        );
        return ok(data.getTests);
      } catch (err) {
        return fail(err);
      }
    },
  );

  // ---- create_test (write) ----
  server.registerTool(
    'create_test',
    {
      title: 'Create Xray test',
      description:
        'Create a new Xray Test issue. WRITES to Jira/Xray. Manual tests take `steps`; ' +
        'Cucumber tests take `gherkin`. Confirm project and content before running.',
      inputSchema: {
        projectKey: z.string().describe('Jira project key, e.g. PROJ.'),
        summary: z.string().describe('Test issue summary/title.'),
        testType: z.enum(['Manual', 'Cucumber', 'Generic']).default('Manual').describe('Xray test type.'),
        description: z.string().optional().describe('Optional Jira description.'),
        steps: z
          .array(
            z.object({
              action: z.string().describe('Step action.'),
              data: z.string().optional().describe('Step data.'),
              result: z.string().optional().describe('Expected result.'),
            }),
          )
          .optional()
          .describe('Manual test steps (Manual type only).'),
        gherkin: z.string().optional().describe('Gherkin scenario text (Cucumber type only).'),
      },
    },
    async ({ projectKey, summary, testType, description, steps, gherkin }) => {
      try {
        const jiraFields: Record<string, unknown> = { summary, project: { key: projectKey } };
        // Some Jira projects make Description mandatory on create; default it to the
        // summary so creation never fails for lack of one, while allowing an explicit override.
        jiraFields.description = description ?? summary;

        const data = await client.graphql<{ createTest: { test: unknown; warnings: string[] } }>(
          `mutation CreateTest(
            $testType: UpdateTestTypeInput!, $steps: [CreateStepInput], $gherkin: String, $jira: JSON!
          ) {
            createTest(testType: $testType, steps: $steps, gherkin: $gherkin, jira: { fields: $jira }) {
              test { issueId testType { name } jira(fields: ["key", "summary"]) }
              warnings
            }
          }`,
          {
            testType: { name: testType },
            steps: testType === 'Manual' ? steps ?? [] : undefined,
            gherkin: testType === 'Cucumber' ? gherkin : undefined,
            jira: jiraFields,
          },
        );
        return ok(data.createTest);
      } catch (err) {
        return fail(err);
      }
    },
  );

  // ---- update_test (write) ----
  server.registerTool(
    'update_test',
    {
      title: 'Update Xray test',
      description:
        'Update an existing Xray Test (by issueId). WRITES to Jira/Xray. ' +
        'Can change the test type and/or append manual steps. Use get_tests to find the issueId.',
      inputSchema: {
        issueId: z.string().describe('Internal Xray issueId of the Test (from get_tests).'),
        testType: z.enum(['Manual', 'Cucumber', 'Generic']).optional().describe('New test type, if changing.'),
        addSteps: z
          .array(
            z.object({
              action: z.string(),
              data: z.string().optional(),
              result: z.string().optional(),
            }),
          )
          .optional()
          .describe('Manual steps to append to the test.'),
      },
    },
    async ({ issueId, testType, addSteps }) => {
      try {
        if (!testType && (!addSteps || addSteps.length === 0)) {
          return fail(new Error('Nothing to update: provide testType and/or addSteps.'));
        }
        const results: Record<string, unknown> = {};
        if (testType) {
          const d = await client.graphql<{ updateTestType: { issueId: string } }>(
            `mutation UpdateTestType($issueId: String!, $testType: UpdateTestTypeInput!) {
              updateTestType(issueId: $issueId, testType: $testType) { issueId testType { name } }
            }`,
            { issueId, testType: { name: testType } },
          );
          results.updateTestType = d.updateTestType;
        }
        if (addSteps?.length) {
          const added = [];
          for (const step of addSteps) {
            const d = await client.graphql<{ addTestStep: { id: string } }>(
              `mutation AddTestStep($issueId: String!, $step: CreateStepInput!) {
                addTestStep(issueId: $issueId, step: $step) { id action data result }
              }`,
              { issueId, step },
            );
            added.push(d.addTestStep);
          }
          results.addedSteps = added;
        }
        return ok(results);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
