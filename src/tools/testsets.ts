import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { XrayClient } from '../xrayClient.js';
import { ok, fail } from './shared.js';

/** Test Set tools (Xray GraphQL): group Tests under a Test Set issue. */
export function registerTestSetTools(server: McpServer, client: XrayClient): void {
  server.registerTool(
    'add_tests_to_test_set',
    {
      title: 'Add tests to a Test Set',
      description:
        'Add Test issues to an existing Xray Test Set. WRITES to Jira/Xray. ' +
        'Use get_tests / create_test to obtain the test issueIds, and the Test Set issueId ' +
        '(its Jira numeric id).',
      inputSchema: {
        testSetIssueId: z.string().describe('Internal Xray issueId of the Test Set (its Jira numeric id).'),
        testIssueIds: z.array(z.string()).min(1).describe('Internal Xray issueIds of Tests to add.'),
      },
    },
    async ({ testSetIssueId, testIssueIds }) => {
      try {
        const data = await client.graphql<{ addTestsToTestSet: unknown }>(
          `mutation AddTestsToTestSet($issueId: String!, $testIssueIds: [String]!) {
            addTestsToTestSet(issueId: $issueId, testIssueIds: $testIssueIds) {
              addedTests
              warning
            }
          }`,
          { issueId: testSetIssueId, testIssueIds },
        );
        return ok(data.addTestsToTestSet);
      } catch (err) {
        return fail(err);
      }
    },
  );
}