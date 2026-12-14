import { describe, expect, it } from 'vitest';
import {
  buildMcpConfigSnippet,
  FOUNDRY_API_BASE_URL,
  FOUNDRY_MCP_URL,
} from '../apiKeysClient';

describe('apiKeysClient endpoints and MCP snippet builder', () => {
  it('exposes canonical Foundry API and MCP URLs', () => {
    expect(FOUNDRY_API_BASE_URL).toBe('https://app.foundrylift.com/api/v1');
    expect(FOUNDRY_MCP_URL).toBe('https://app.foundrylift.com/mcp');
  });

  it('builds a valid JSON MCP client config snippet with Authorization Bearer header', () => {
    const defaultSnippet = buildMcpConfigSnippet();
    const parsedDefault = JSON.parse(defaultSnippet) as {
      mcpServers: { foundry: { url: string; headers: { Authorization: string } } };
    };
    expect(parsedDefault.mcpServers.foundry.url).toBe('https://app.foundrylift.com/mcp');
    expect(parsedDefault.mcpServers.foundry.headers.Authorization).toBe(
      'Bearer YOUR_FOUNDRY_API_KEY'
    );

    const customSnippet = buildMcpConfigSnippet('fnd_live_abc123');
    const parsedCustom = JSON.parse(customSnippet) as {
      mcpServers: { foundry: { url: string; headers: { Authorization: string } } };
    };
    expect(parsedCustom.mcpServers.foundry.headers.Authorization).toBe(
      'Bearer fnd_live_abc123'
    );
  });
});
