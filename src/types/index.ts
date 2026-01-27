/**
 * Represents a single line in a parsed .env file
 */
export interface ParsedLine {
  type: 'key' | 'comment' | 'empty';
  key?: string;
  value?: string;
  raw: string;
  hasExport?: boolean;
  lineNumber: number;
}

/**
 * Key-value pairs extracted from .env file
 */
export type KeyValueMap = Record<string, string>;

/**
 * Parsed file data including raw lines and extracted key-values
 */
export interface FileData {
  parsed: ParsedLine[];
  keyValues: KeyValueMap;
}

/**
 * Files data mapping file paths to their parsed data
 */
export type FilesData = Record<string, FileData>;

/**
 * Status for a key in a specific file
 */
export interface KeyStatus {
  status: 'present' | 'missing';
  value: string | null;
}

/**
 * Matrix entry for a key across all files
 */
export type MatrixEntry = Record<string, KeyStatus> & {
  _overall: 'match' | 'mismatch' | 'missing';
};

/**
 * Comparison matrix mapping keys to their status across files
 */
export type ComparisonMatrix = Record<string, MatrixEntry>;

/**
 * Complete comparison result
 */
export interface ComparisonResult {
  files: string[];
  keys: string[];
  matrix: ComparisonMatrix;
  filesData: FilesData;
}

/**
 * Value conflict during merge
 */
export interface ConflictValue {
  file: string;
  value: string | undefined;
}

/**
 * Conflict information for a key
 */
export interface Conflict {
  key: string;
  values: ConflictValue[];
}

/**
 * Key-value pair for merge output
 */
export interface KeyValuePair {
  key: string;
  value: string;
}

/**
 * Merge analysis result
 */
export interface MergeResult {
  conflicts: Conflict[];
  agreed: KeyValuePair[];
  fileDataMap: FilesData;
}

/**
 * Schema validation result
 */
export interface ValidationResult {
  valid: boolean;
  errors: Array<{
    instancePath?: string;
    message?: string;
  }>;
  keyValues: KeyValueMap;
}

/**
 * Type validation error
 */
export interface TypeValidationError {
  key: string;
  expected: string;
  actual: string;
}

/**
 * Table cell with styling information
 */
export interface TableCell {
  text: string;
  status: 'match' | 'mismatch' | 'missing';
}

/**
 * Export format types
 */
export type ExportFormat =
  | 'docker-compose'
  | 'k8s-config'
  | 'k8s-secret'
  | 'json'
  | 'yaml'
  | 'terraform';

/**
 * Export options
 */
export interface ExportOptions {
  format: ExportFormat;
  outputFile?: string;
  resourceName?: string;
  namespace?: string;
}

/**
 * GCP Secret metadata
 */
export interface GCPSecretMetadata {
  name: string;
  createTime: string;
  latestVersion: string;
}

/**
 * GCP configuration options
 */
export interface GCPOptions {
  projectId: string;
  keyFile?: string;
  filter?: string;
}

/**
 * Sync result for cloud operations
 */
export interface SyncResult {
  added: string[];
  updated: string[];
  deleted: string[];
  conflicts: Array<{
    key: string;
    localValue: string;
    cloudValue: string;
  }>;
}

