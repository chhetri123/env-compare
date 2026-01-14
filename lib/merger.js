import fs from "fs";
import { parseEnvFile, extractKeyValues } from "./parser.js";

/**
 * Merge multiple env files
 * @param {Array} filePaths - Files to merge
 * @returns {Object} Merged data with conflicts
 */
export function analyzeForMerge(filePaths) {
  const allKeys = new Set();
  const fileDataMap = {};

  // Parse all files
  filePaths.forEach((filePath) => {
    const parsed = parseEnvFile(filePath);
    const keyValues = extractKeyValues(parsed);
    fileDataMap[filePath] = { parsed, keyValues };
    Object.keys(keyValues).forEach((key) => allKeys.add(key));
  });

  // Find conflicts and unique values
  const conflicts = [];
  const agreed = [];

  Array.from(allKeys).forEach((key) => {
    const values = filePaths
      .map((file) => fileDataMap[file].keyValues[key])
      .filter((v) => v !== undefined);

    const uniqueValues = [...new Set(values)];

    if (uniqueValues.length > 1) {
      conflicts.push({
        key,
        values: filePaths.map((file) => ({
          file,
          value: fileDataMap[file].keyValues[key],
        })),
      });
    } else {
      agreed.push({ key, value: uniqueValues[0] });
    }
  });

  return { conflicts, agreed, fileDataMap };
}

/**
 * Write merged content to file
 * @param {string} outputPath - Output file path
 * @param {Array} keyValuePairs - Array of {key, value} objects
 */
export function writeMergedFile(outputPath, keyValuePairs) {
  const lines = [
    "# Merged .env file",
    `# Generated: ${new Date().toISOString()}`,
    "",
  ];

  keyValuePairs.forEach(({ key, value }) => {
    lines.push(`${key}=${value}`);
  });

  fs.writeFileSync(outputPath, lines.join("\n") + "\n", "utf-8");
}
