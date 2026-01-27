import { KeyValueMap, ExportOptions } from '../types/index.js';

/**
 * Base exporter interface
 */
export interface Exporter {
  export(envData: KeyValueMap, options: ExportOptions): string;
}

/**
 * Docker Compose Exporter
 */
export class DockerComposeExporter implements Exporter {
  export(envData: KeyValueMap, options: ExportOptions): string {
    const serviceName = options.resourceName || 'app';
    
    const envLines = Object.entries(envData).map(
      ([key, value]) => `      - ${key}=${value}`
    );

    return `version: '3.8'
services:
  ${serviceName}:
    environment:
${envLines.join('\n')}
`;
  }
}

/**
 * Kubernetes ConfigMap Exporter
 */
export class KubernetesConfigMapExporter implements Exporter {
  export(envData: KeyValueMap, options: ExportOptions): string {
    const name = options.resourceName || 'app-config';
    const namespace = options.namespace || 'default';

    const dataLines = Object.entries(envData).map(
      ([key, value]) => `  ${key}: "${value}"`
    );

    return `apiVersion: v1
kind: ConfigMap
metadata:
  name: ${name}
  namespace: ${namespace}
data:
${dataLines.join('\n')}
`;
  }
}

/**
 * Kubernetes Secret Exporter (base64 encoded)
 */
export class KubernetesSecretExporter implements Exporter {
  export(envData: KeyValueMap, options: ExportOptions): string {
    const name = options.resourceName || 'app-secret';
    const namespace = options.namespace || 'default';

    const dataLines = Object.entries(envData).map(([key, value]) => {
      const encoded = Buffer.from(value, 'utf-8').toString('base64');
      return `  ${key}: ${encoded}`;
    });

    return `apiVersion: v1
kind: Secret
metadata:
  name: ${name}
  namespace: ${namespace}
type: Opaque
data:
${dataLines.join('\n')}
`;
  }
}

/**
 * JSON Exporter
 */
export class JSONExporter implements Exporter {
  export(envData: KeyValueMap, _options: ExportOptions): string {
    return JSON.stringify(envData, null, 2) + '\n';
  }
}

/**
 * YAML Exporter
 */
export class YAMLExporter implements Exporter {
  export(envData: KeyValueMap, _options: ExportOptions): string {
    const lines: string[] = [];

    for (const [key, value] of Object.entries(envData)) {
      // Escape special YAML characters
      const needsQuotes = /[:#@\[\]{}|>*&!%`]/.test(value) || value.includes('\n');
      const yamlValue = needsQuotes ? `"${value.replace(/"/g, '\\"')}"` : value;
      lines.push(`${key}: ${yamlValue}`);
    }

    return lines.join('\n') + '\n';
  }
}

/**
 * Terraform Variables Exporter
 */
export class TerraformExporter implements Exporter {
  export(envData: KeyValueMap, _options: ExportOptions): string {
    const lines: string[] = [];

    for (const [key, value] of Object.entries(envData)) {
      // Escape quotes in Terraform
      const tfValue = value.replace(/"/g, '\\"');
      lines.push(`${key} = "${tfValue}"`);
    }

    return lines.join('\n') + '\n';
  }
}

/**
 * Factory function to get the appropriate exporter
 */
export function getExporter(format: string): Exporter {
  switch (format) {
    case 'docker-compose':
      return new DockerComposeExporter();
    case 'k8s-config':
      return new KubernetesConfigMapExporter();
    case 'k8s-secret':
      return new KubernetesSecretExporter();
    case 'json':
      return new JSONExporter();
    case 'yaml':
      return new YAMLExporter();
    case 'terraform':
      return new TerraformExporter();
    default:
      throw new Error(`Unsupported export format: ${format}`);
  }
}
