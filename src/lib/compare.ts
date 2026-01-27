import { parseEnvFile, extractKeyValues } from "./parser.js";
import {
  ComparisonResult,
  FilesData,
  ComparisonMatrix,
  MatrixEntry,
  KeyStatus,
} from "../types/index.js";

/**
 * Compare multiple .env files and identify differences
 * @param filePaths - Array of .env file paths to compare
 * @returns Comparison results with keys, files, and values
 */
export function compareEnvFiles(filePaths: string[]): ComparisonResult {
  // Parse all files
  const filesData: FilesData = {};
  const allKeys = new Set<string>();

  for (const filePath of filePaths) {
    const parsed = parseEnvFile(filePath);
    const keyValues = extractKeyValues(parsed);

    filesData[filePath] = {
      parsed: parsed,
      keyValues: keyValues,
    };

    // Collect all unique keys
    Object.keys(keyValues).forEach((key) => allKeys.add(key));
  }

  // Build comparison matrix
  const matrix: ComparisonMatrix = {};
  const keys = Array.from(allKeys).sort();

  // For each key, check its status in each file
  for (const key of keys) {
    const matrixEntry: MatrixEntry = {} as MatrixEntry;

    for (const filePath of filePaths) {
      const keyValues = filesData[filePath].keyValues;

      if (!(key in keyValues)) {
        matrixEntry[filePath] = {
          status: "missing",
          value: null,
        };
      } else {
        matrixEntry[filePath] = {
          status: "present",
          value: keyValues[key],
        };
      }
    }

    matrix[key] = matrixEntry;
  }

  // Determine overall status for each key
  for (const key of keys) {
    const matrixEntries = Object.entries(matrix[key]).filter(
      ([k]) => k !== "_overall"
    );

    const values = matrixEntries
      .map(([, item]) => item as KeyStatus)
      .filter((item) => item.status === "present")
      .map((item) => item.value);

    const uniqueValues = new Set(values);
    const hasMissing = matrixEntries
      .map(([, item]) => item as KeyStatus)
      .some((item) => item.status === "missing");

    let overallStatus: "match" | "mismatch" | "missing";
    if (hasMissing) {
      overallStatus = "missing";
    } else if (uniqueValues.size > 1) {
      overallStatus = "mismatch";
    } else {
      overallStatus = "match";
    }

    // Add overall status to each key
    matrix[key]._overall = overallStatus;
  }

  return {
    files: filePaths,
    keys,
    matrix,
    filesData,
  };
}

/**
 * Find missing keys in target files compared to master
 * @param filesData - Files data from comparison
 * @param masterFile - Master file path
 * @param targetFiles - Target file paths
 * @returns Object mapping target files to their missing keys
 */
export function findMissingKeys(
  filesData: FilesData,
  masterFile: string,
  targetFiles: string[]
): Record<string, string[]> {
  const masterKeys = Object.keys(filesData[masterFile].keyValues);
  const missing: Record<string, string[]> = {};

  for (const targetFile of targetFiles) {
    const targetKeys = Object.keys(filesData[targetFile].keyValues);
    missing[targetFile] = masterKeys.filter((key) => !targetKeys.includes(key));
  }

  return missing;
}

/**
 * Check if a key should be masked for security
 * @param key - The environment variable key
 * @returns True if key should be masked
 */
export function shouldMaskKey(key: string): boolean {
  const sensitivePatterns = [
    "SECRET",
    "KEY",
    "TOKEN",
    "PASS",
    "PASSWORD",
    "API_KEY",
    "PRIVATE",
  ];
  const upperKey = key.toUpperCase();

  return sensitivePatterns.some((pattern) => upperKey.includes(pattern));
}

/**
 * Mask a sensitive value
 * @param value - The value to mask
 * @returns Masked value
 */
export function maskValue(value: string): string {
  if (!value || value.length === 0) {
    return "";
  }

  if (value.length <= 4) {
    return "*".repeat(value.length);
  }

  // Show first few characters and mask the rest
  const visibleChars = Math.min(4, Math.floor(value.length * 0.2));
  const visible = value.substring(0, visibleChars);
  const masked = "*".repeat(5);

  return `${visible}${masked}`;
}

/**
 * Get display value (masked if sensitive)
 * @param key - The environment variable key
 * @param value - The value
 * @returns Display value
 */
export function getDisplayValue(key: string, value: string | null): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (shouldMaskKey(key)) {
    return maskValue(value);
  }

  return value;
}

/**
 * Filter comparison to show only differences
 * @param comparison - Full comparison object
 * @returns Filtered comparison with only mismatched/missing keys
 */
export function filterDifferences(
  comparison: ComparisonResult
): ComparisonResult {
  const { keys, matrix, files, filesData } = comparison;

  const diffKeys = keys.filter((key) => {
    const status = matrix[key]._overall;
    return status === "mismatch" || status === "missing";
  });

  const filteredMatrix: ComparisonMatrix = {};
  diffKeys.forEach((key) => {
    filteredMatrix[key] = matrix[key];
  });

  return {
    files,
    keys: diffKeys,
    matrix: filteredMatrix,
    filesData,
  };
}

/**
 * Filter comparison by key name pattern
 * @param comparison - Full comparison object
 * @param searchTerm - Search term (case-insensitive)
 * @returns Filtered comparison
 */
export function filterBySearch(
  comparison: ComparisonResult,
  searchTerm: string
): ComparisonResult {
  const { keys, matrix, files, filesData } = comparison;
  const searchLower = searchTerm.toLowerCase();

  const matchingKeys = keys.filter((key) =>
    key.toLowerCase().includes(searchLower)
  );

  const filteredMatrix: ComparisonMatrix = {};
  matchingKeys.forEach((key) => {
    filteredMatrix[key] = matrix[key];
  });

  return {
    files,
    keys: matchingKeys,
    matrix: filteredMatrix,
    filesData,
  };
}
