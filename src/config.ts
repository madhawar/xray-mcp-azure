import { DefaultAzureCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';

export interface XrayCredentials {
  clientId: string;
  clientSecret: string;
}

/**
 * Resolve the Xray client_id / client_secret without ever storing them on disk.
 *
 * Resolution order:
 *  1. Direct env vars XRAY_CLIENT_ID + XRAY_CLIENT_SECRET, if both are set. This covers
 *     CI and Azure-hosted runs where the platform injects them as application settings
 *     (optionally themselves backed by Key Vault references).
 *  2. Azure Key Vault: fetch the two secrets from the vault at XRAY_KEY_VAULT_URL using
 *     DefaultAzureCredential — `az login` locally, managed identity in Azure. Nothing is
 *     persisted; the developer just needs to be signed in.
 *
 * Non-secret config (vault URL + secret names) is expected from the environment (e.g. the
 * `env` block of the `xray` entry in .mcp.json), never the secrets themselves.
 */
export async function loadCredentials(): Promise<XrayCredentials> {
  const directId = process.env.XRAY_CLIENT_ID;
  const directSecret = process.env.XRAY_CLIENT_SECRET;
  if (directId && directSecret) {
    return { clientId: directId, clientSecret: directSecret };
  }

  const vaultUrl = process.env.XRAY_KEY_VAULT_URL;
  if (!vaultUrl) {
    throw new Error(
      'No Xray credentials available. Set XRAY_KEY_VAULT_URL (preferred) so they can be read ' +
        'from Azure Key Vault via DefaultAzureCredential, or set XRAY_CLIENT_ID + ' +
        'XRAY_CLIENT_SECRET directly. See README.',
    );
  }

  const idSecretName = process.env.XRAY_CLIENT_ID_SECRET_NAME ?? 'xray-client-id';
  const secretSecretName = process.env.XRAY_CLIENT_SECRET_SECRET_NAME ?? 'xray-client-secret';

  const client = new SecretClient(vaultUrl, new DefaultAzureCredential());
  const [idResult, secretResult] = await Promise.all([
    client.getSecret(idSecretName),
    client.getSecret(secretSecretName),
  ]);

  const clientId = idResult.value;
  const clientSecret = secretResult.value;
  if (!clientId || !clientSecret) {
    throw new Error(
      `Key Vault secrets resolved empty (id="${idSecretName}", secret="${secretSecretName}"). ` +
        'Check the secret names and that your identity has Key Vault Secrets User access.',
    );
  }
  return { clientId, clientSecret };
}
