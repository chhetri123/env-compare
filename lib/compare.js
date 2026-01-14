import { parseEnvFile, extractKeyValues } from "./parser.js";

/**
 * Compare multiple .env files and identify differences
 * @param {Array} filePaths - Array of .env file paths to compare
 * @returns {Object} Comparison results with keys, files, and values
 */
export function compareEnvFiles(filePaths) {
  // Parse all files
  const filesData = {};
  const allKeys = new Set();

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
  const comparison = {
    files: filePaths,
    keys: Array.from(allKeys).sort(),
    matrix: {},
    filesData: filesData,
  };

  // For each key, check its status in each file
  for (const key of comparison.keys) {
    comparison.matrix[key] = {};

    for (const filePath of filePaths) {
      const keyValues = filesData[filePath].keyValues;

      if (!(key in keyValues)) {
        comparison.matrix[key][filePath] = {
          status: "missing",
          value: null,
        };
      } else {
        comparison.matrix[key][filePath] = {
          status: "present",
          value: keyValues[key],
        };
      }
    }
  }

  // Determine overall status for each key
  for (const key of comparison.keys) {
    const values = Object.values(comparison.matrix[key])
      .filter((item) => item.status === "present")
      .map((item) => item.value);

    const uniqueValues = new Set(values);
    const hasMissing = Object.values(comparison.matrix[key]).some(
      (item) => item.status === "missing"
    );

    let overallStatus;
    if (hasMissing) {
      overallStatus = "missing";
    } else if (uniqueValues.size > 1) {
      overallStatus = "mismatch";
    } else {
      overallStatus = "match";
    }

    // Add overall status to each key
    comparison.matrix[key]._overall = overallStatus;
  }

  return comparison;
}

/**
 * Find missing keys in target files compared to master
 * @param {Object} filesData - Files data from comparison
 * @param {string} masterFile - Master file path
 * @param {Array} targetFiles - Target file paths
 * @returns {Object} Object mapping target files to their missing keys
 */
export function findMissingKeys(filesData, masterFile, targetFiles) {
  const masterKeys = Object.keys(filesData[masterFile].keyValues);
  const missing = {};

  for (const targetFile of targetFiles) {
    const targetKeys = Object.keys(filesData[targetFile].keyValues);
    missing[targetFile] = masterKeys.filter((key) => !targetKeys.includes(key));
  }

  return missing;
}

/**
 * Check if a key should be masked for security
 * @param {string} key - The environment variable key
 * @returns {boolean} True if key should be masked
 */
export function shouldMaskKey(key) {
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
 * @param {string} value - The value to mask
 * @returns {string} Masked value
 */
export function maskValue(value) {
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
 * @param {string} key - The environment variable key
 * @param {string} value - The value
 * @returns {string} Display value
 */
export function getDisplayValue(key, value) {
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
 * @param {Object} comparison - Full comparison object
 * @returns {Object} Filtered comparison with only mismatched/missing keys
 */
export function filterDifferences(comparison) {
  const { keys, matrix, files, filesData } = comparison;

  const diffKeys = keys.filter((key) => {
    const status = matrix[key]._overall;
    return status === "mismatch" || status === "missing";
  });

  const filteredMatrix = {};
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
 * @param {Object} comparison - Full comparison object
 * @param {string} searchTerm - Search term (case-insensitive)
 * @returns {Object} Filtered comparison
 */
export function filterBySearch(comparison, searchTerm) {
  const { keys, matrix, files, filesData } = comparison;
  const searchLower = searchTerm.toLowerCase();

  const matchingKeys = keys.filter((key) =>
    key.toLowerCase().includes(searchLower)
  );

  const filteredMatrix = {};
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
