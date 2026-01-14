import fs from "fs";

/**
 * Custom .env parser that preserves comments, empty lines, and formatting
 * Each line is stored as an object with metadata for comment-safe operations
 */

/**
 * Parse a .env file into structured line objects
 * @param {string} filePath - Path to the .env file
 * @returns {Array} Array of line objects with type, key, value, and raw content
 */
export function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return [];
  }

  const content = fs.readFileSync(filePath, "utf-8");
  const lines = content.split("\n");
  const parsed = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    // Empty line
    if (trimmed === "") {
      parsed.push({
        type: "empty",
        raw: raw,
        lineNumber: i + 1,
      });
      continue;
    }

    // Comment line (starts with #)
    if (trimmed.startsWith("#")) {
      parsed.push({
        type: "comment",
        raw: raw,
        lineNumber: i + 1,
      });
      continue;
    }

    // Key-value pair
    // Handle formats: KEY=VALUE, export KEY=VALUE
    let line = trimmed;
    const hasExport = line.startsWith("export ");
    if (hasExport) {
      line = line.substring(7).trim();
    }

    const equalIndex = line.indexOf("=");
    if (equalIndex === -1) {
      // Not a valid key-value pair, treat as comment
      parsed.push({
        type: "comment",
        raw: raw,
        lineNumber: i + 1,
      });
      continue;
    }

    const key = line.substring(0, equalIndex).trim();
    let value = line.substring(equalIndex + 1).trim();

    // Handle quoted values
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    // Handle inline comments (e.g., KEY=VALUE # comment)
    const inlineCommentMatch = value.match(/^([^#]*?)\s*#/);
    if (
      inlineCommentMatch &&
      !value.startsWith('"') &&
      !value.startsWith("'")
    ) {
      value = inlineCommentMatch[1].trim();
    }

    parsed.push({
      type: "key",
      key: key,
      value: value,
      raw: raw,
      hasExport: hasExport,
      lineNumber: i + 1,
    });
  }

  return parsed;
}

/**
 * Extract all key-value pairs from parsed lines
 * @param {Array} parsedLines - Array of parsed line objects
 * @returns {Object} Object with key-value pairs
 */
export function extractKeyValues(parsedLines) {
  const keyValues = {};

  for (const line of parsedLines) {
    if (line.type === "key") {
      keyValues[line.key] = line.value;
    }
  }

  return keyValues;
}

/**
 * Check if a key exists in parsed lines
 * @param {Array} parsedLines - Array of parsed line objects
 * @param {string} key - Key to check
 * @returns {boolean} True if key exists
 */
export function hasKey(parsedLines, key) {
  return parsedLines.some((line) => line.type === "key" && line.key === key);
}

/**
 * Append a new key-value pair to a .env file (comment-safe)
 * @param {string} filePath - Path to the .env file
 * @param {string} key - Key to add
 * @param {string} value - Value to add
 */
export function appendKeyToFile(filePath, key, value) {
  const content = fs.readFileSync(filePath, "utf-8");

  // Ensure file ends with newline before appending
  let newContent = content;
  if (!content.endsWith("\n") && content.length > 0) {
    newContent += "\n";
  }

  // Append the new key-value pair
  newContent += `${key}=${value}\n`;

  fs.writeFileSync(filePath, newContent, "utf-8");
}

/**
 * Generate .env.example content by stripping values but keeping comments
 * @param {Array} parsedLines - Array of parsed line objects
 * @returns {string} Content for .env.example file
 */
export function generateExample(parsedLines) {
  const lines = [];

  for (const line of parsedLines) {
    if (line.type === "comment" || line.type === "empty") {
      lines.push(line.raw);
    } else if (line.type === "key") {
      // Keep the key but strip the value
      const prefix = line.hasExport ? "export " : "";
      lines.push(`${prefix}${line.key}=`);
    }
  }

  return lines.join("\n");
}

/**
 * Discover all .env* files in the current directory
 * @param {string} directory - Directory to scan
 * @returns {Array} Array of .env file paths
 */
export function discoverEnvFiles(directory = ".") {
  const files = fs.readdirSync(directory);
  const envFiles = files
    .filter((file) => file.startsWith(".env"))
    .map((file) => `${directory}/${file}`.replace(/^\.\//, ""))
    .filter((file) => {
      // Exclude directories and common ignore patterns
      try {
        const stat = fs.statSync(file);
        return stat.isFile();
      } catch {
        return false;
      }
    });

  return envFiles.sort();
}
