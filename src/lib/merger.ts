import fs from "fs";
import { parseEnvFile, extractKeyValues } from "./parser.js";
import {
  FilesData,
  MergeResult,
  KeyValuePair,
  Conflict,
} from "../types/index.js";

/**
 * Merge multiple env files
 * @param filePaths - Files to merge
 * @returns Merged data with conflicts
 */
export function analyzeForMerge(filePaths: string[]): MergeResult {
  const allKeys = new Set<string>();
  const fileDataMap: FilesData = {};

  // Parse all files
  filePaths.forEach((filePath) => {
    const parsed = parseEnvFile(filePath);
    const keyValues = extractKeyValues(parsed);
    fileDataMap[filePath] = { parsed, keyValues };
    Object.keys(keyValues).forEach((key) => allKeys.add(key));
  });

  // Find conflicts and unique values
  const conflicts: Conflict[] = [];
  const agreed: KeyValuePair[] = [];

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
 * @param outputPath - Output file path
 * @param keyValuePairs - Array of {key, value} objects
 */
export function writeMergedFile(
  outputPath: string,
  keyValuePairs: KeyValuePair[]
): void {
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
