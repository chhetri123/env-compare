import { SecretManagerServiceClient } from '@google-cloud/secret-manager';
import fs from 'fs';
import {
  KeyValueMap,
  GCPOptions,
  GCPSecretMetadata,
  SyncResult,
} from '../../types/index.js';
import { parseEnvFile, extractKeyValues } from '../parser.js';
import { handleGCPError } from './gcp-errors.js';

/**
 * GCP Secret Manager Integration
 */
export class GCPSecretManager {
  private client: SecretManagerServiceClient;
  private projectId: string;

  constructor(options: GCPOptions) {
    this.projectId = options.projectId;

    // Initialize client with optional key file
    const clientOptions = options.keyFile
      ? { keyFilename: options.keyFile }
      : {}; // Uses Application Default Credentials

    this.client = new SecretManagerServiceClient(clientOptions);
  }

  /**
   * Pull secrets from GCP Secret Manager
   * @param filter - Optional filter for secret names
   * @returns Key-value pairs of secrets
   */
  async pull(filter?: string): Promise<KeyValueMap> {
    const secrets: KeyValueMap = {};
    const parent = `projects/${this.projectId}`;

    try {
      // List all secrets
      const [secretsList] = await this.client.listSecrets({ parent });

      for (const secret of secretsList) {
        const secretName = secret.name?.split('/').pop();
        if (!secretName) continue;

        // Apply filter if provided
        if (filter && !secretName.startsWith(filter)) {
          continue;
        }

        // Get the latest version of the secret
        const versionName = `${secret.name}/versions/latest`;
        try {
          const [version] = await this.client.accessSecretVersion({
            name: versionName,
          });

          const payloadData = version.payload?.data;
          if (payloadData) {
            const payload = payloadData.toString('utf-8');
            secrets[secretName] = payload;
          }
        } catch (error) {
          console.warn(
            `Warning: Could not access secret ${secretName}:`,
            (error as Error).message
          );
        }
      }

      return secrets;
    } catch (error) {
      handleGCPError(error as Error);
    }
  }

  /**
   * Push secrets to GCP Secret Manager
   * @param envData - Key-value pairs to push
   * @param dryRun - If true, only show what would be changed
   * @returns Array of created/updated secret names
   */
  async push(
    envData: KeyValueMap,
    dryRun: boolean = false
  ): Promise<string[]> {
    const parent = `projects/${this.projectId}`;
    const updatedSecrets: string[] = [];

    try {
      for (const [key, value] of Object.entries(envData)) {
        const secretId = key;
        const secretName = `${parent}/secrets/${secretId}`;

        if (dryRun) {
          console.log(`[DRY RUN] Would create/update secret: ${secretId}`);
          updatedSecrets.push(secretId);
          continue;
        }

        try {
          // Try to get the existing secret
          await this.client.getSecret({ name: secretName });

          // Secret exists, add a new version
          await this.client.addSecretVersion({
            parent: secretName,
            payload: {
              data: Buffer.from(value, 'utf8'),
            },
          });

          updatedSecrets.push(secretId);
        } catch (error) {
          // Secret doesn't exist, create it
          await this.client.createSecret({
            parent,
            secretId,
            secret: {
              replication: {
                automatic: {},
              },
            },
          });

          // Add the initial version
          await this.client.addSecretVersion({
            parent: secretName,
            payload: {
              data: Buffer.from(value, 'utf8'),
            },
          });

          updatedSecrets.push(secretId);
        }
      }

      return updatedSecrets;
    } catch (error) {
      handleGCPError(error as Error);
    }
  }

  /**
   * Sync local .env file with GCP Secret Manager
   * @param localFile - Path to local .env file
   * @returns Sync result showing changes
   */
  async sync(localFile: string): Promise<SyncResult> {
    const result: SyncResult = {
      added: [],
      updated: [],
      deleted: [],
      conflicts: [],
    };

    try {
      // Get local env data
      const parsed = parseEnvFile(localFile);
      const localData = extractKeyValues(parsed);

      // Get GCP secrets
      const cloudData = await this.pull();

      // Find differences
      const localKeys = new Set(Object.keys(localData));
      const cloudKeys = new Set(Object.keys(cloudData));

      // Keys only in local (need to push)
      for (const key of localKeys) {
        if (!cloudKeys.has(key)) {
          result.added.push(key);
        } else if (localData[key] !== cloudData[key]) {
          // Key exists in both but values differ
          result.conflicts.push({
            key,
            localValue: localData[key],
            cloudValue: cloudData[key],
          });
        }
      }

      // Keys only in cloud (extra in cloud)
      for (const key of cloudKeys) {
        if (!localKeys.has(key)) {
          result.deleted.push(key);
        }
      }

      return result;
    } catch (error) {
      handleGCPError(error as Error);
    }
  }

  /**
   * List all secrets in GCP Secret Manager
   * @returns Array of secret metadata
   */
  async list(): Promise<GCPSecretMetadata[]> {
    const parent = `projects/${this.projectId}`;
    const secretsMetadata: GCPSecretMetadata[] = [];

    try {
      const [secrets] = await this.client.listSecrets({ parent });

      for (const secret of secrets) {
        const secretName = secret.name?.split('/').pop() || '';
        const createTime = secret.createTime?.seconds?.toString() || '';
        const latestVersion = secret.name
          ? `${secret.name}/versions/latest`
          : '';

        secretsMetadata.push({
          name: secretName,
          createTime: new Date(parseInt(createTime) * 1000).toISOString(),
          latestVersion,
        });
      }

      return secretsMetadata;
    } catch (error) {
      handleGCPError(error as Error);
    }
  }
}

/**
 * Helper function to write pulled secrets to a file
 */
export function writeSecretsToFile(
  secrets: KeyValueMap,
  outputFile: string
): void {
  const lines: string[] = [
    '# Pulled from GCP Secret Manager',
    `# Generated: ${new Date().toISOString()}`,
    '',
  ];

  for (const [key, value] of Object.entries(secrets)) {
    lines.push(`${key}=${value}`);
  }

  fs.writeFileSync(outputFile, lines.join('\n') + '\n', 'utf-8');
}
