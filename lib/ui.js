import chalk from "chalk";
import { getDisplayValue } from "./compare.js";

/**
 * Display comparison results in a multi-column matrix table
 * @param {Object} comparison - Comparison results from compareEnvFiles
 */
export function displayComparisonTable(comparison) {
  const { files, keys, matrix } = comparison;

  if (keys.length === 0) {
    console.log(
      chalk.yellow("⚠️  No environment variables found in any file.")
    );
    return;
  }

  // Build table data
  const headers = ["Key", ...files.map((f) => getFileDisplayName(f))];
  const rows = keys.map((key) => {
    const row = [key];
    const overallStatus = matrix[key]._overall;

    for (const file of files) {
      const item = matrix[key][file];
      const displayValue = getDisplayValue(key, item.value);

      if (item.status === "missing") {
        row.push({ text: "❌ Missing", status: "missing" });
      } else if (overallStatus === "match") {
        row.push({ text: `✅ ${displayValue}`, status: "match" });
      } else {
        row.push({ text: `⚠️  ${displayValue}`, status: "mismatch" });
      }
    }

    return row;
  });

  // Render custom table
  renderTable(headers, rows);

  // Print summary
  printSummary(comparison);
}

/**
 * Render a custom table with proper formatting
 * @param {Array} headers - Table headers
 * @param {Array} rows - Table rows
 */
function renderTable(headers, rows) {
  const termWidth = process.stdout.columns || 120;
  const numCols = headers.length;

  // Calculate column widths - simple and reliable
  const minKeyWidth = 22;
  const minValueWidth = 30;
  const borders = (numCols + 1) * 3; // │ chars and spaces
  const availableWidth = termWidth - borders;

  let keyWidth, valueWidth;

  if (availableWidth < minKeyWidth + (numCols - 1) * minValueWidth) {
    // Compact mode
    keyWidth = 20;
    valueWidth = Math.max(
      25,
      Math.floor((availableWidth - keyWidth) / (numCols - 1))
    );
  } else {
    // Normal mode
    keyWidth = Math.min(30, Math.floor(availableWidth * 0.25));
    valueWidth = Math.floor((availableWidth - keyWidth) / (numCols - 1));
  }

  const colWidths = [keyWidth, ...Array(numCols - 1).fill(valueWidth)];

  // Helper to strip ANSI codes for length calculation
  const stripAnsi = (str) => str.replace(/\u001b\[[0-9;]*m/g, "");

  // Helper to pad text to width
  const padText = (text, width) => {
    const plainLen = stripAnsi(text).length;
    if (plainLen >= width) {
      return text.substring(0, width - 1) + "…";
    }
    return text + " ".repeat(width - plainLen);
  };

  // Draw top border
  console.log(
    "\n" +
      chalk.cyan("┌─" + colWidths.map((w) => "─".repeat(w)).join("─┬─") + "─┐")
  );

  // Draw header
  const headerCells = headers.map((h, i) => {
    const styled = chalk.bold.white.bgBlue(h);
    return padText(styled, colWidths[i]);
  });
  console.log(
    chalk.cyan("│ ") + headerCells.join(chalk.cyan(" │ ")) + chalk.cyan(" │")
  );

  // Draw header separator
  console.log(
    chalk.cyan("├─" + colWidths.map((w) => "─".repeat(w)).join("─┼─") + "─┤")
  );

  // Draw rows
  rows.forEach((row, rowIdx) => {
    const cells = row.map((cell, colIdx) => {
      let styled;

      if (colIdx === 0) {
        // Key column
        styled = chalk.bold.cyan(cell);
      } else {
        // Value columns
        if (cell.status === "missing") {
          styled = chalk.red.bold(cell.text);
        } else if (cell.status === "match") {
          styled = chalk.green(cell.text);
        } else {
          styled = chalk.yellow(cell.text);
        }
      }

      return padText(styled, colWidths[colIdx]);
    });

    console.log(
      chalk.cyan("│ ") + cells.join(chalk.cyan(" │ ")) + chalk.cyan(" │")
    );

    // Draw separator between rows
    if (rowIdx < rows.length - 1) {
      console.log(
        chalk.cyan(
          "├─" + colWidths.map((w) => "─".repeat(w)).join("─┼─") + "─┤"
        )
      );
    }
  });

  // Draw bottom border
  console.log(
    chalk.cyan("└─" + colWidths.map((w) => "─".repeat(w)).join("─┴─") + "─┘")
  );
}

/**
 * Get a shorter display name for file paths
 * @param {string} filePath - Full file path
 * @returns {string} Display name
 */
function getFileDisplayName(filePath) {
  const parts = filePath.split("/");
  return parts[parts.length - 1];
}

/**
 * Print summary statistics
 * @param {Object} comparison - Comparison results
 */
function printSummary(comparison) {
  const { keys, matrix, files } = comparison;

  let matchCount = 0;
  let mismatchCount = 0;
  let missingCount = 0;

  for (const key of keys) {
    const status = matrix[key]._overall;
    if (status === "match") matchCount++;
    else if (status === "mismatch") mismatchCount++;
    else if (status === "missing") missingCount++;
  }

  console.log("\n" + "─".repeat(60));
  console.log(chalk.bold.white("📊 COMPARISON SUMMARY"));
  console.log("─".repeat(60));
  console.log(
    chalk.green.bold(`  ✅ Matching:   `) +
      chalk.white(`${matchCount} key(s) have identical values`)
  );
  console.log(
    chalk.yellow.bold(`  ⚠️  Mismatched: `) +
      chalk.white(`${mismatchCount} key(s) have different values`)
  );
  console.log(
    chalk.red.bold(`  ❌ Missing:    `) +
      chalk.white(`${missingCount} key(s) are missing in some files`)
  );
  console.log("─".repeat(60));
  console.log(
    chalk.bold.white(`  📁 Files: ${files.length}`) +
      chalk.gray(` │ `) +
      chalk.bold.white(`🔑 Total Keys: ${keys.length}`)
  );
  console.log("─".repeat(60) + "\n");
}

/**
 * Display error message
 * @param {string} message - Error message
 */
export function displayError(message) {
  console.error(chalk.red.bold("❌ Error: ") + chalk.red(message));
}

/**
 * Display success message
 * @param {string} message - Success message
 */
export function displaySuccess(message) {
  console.log(chalk.green.bold("✅ ") + chalk.green(message));
}

/**
 * Display info message
 * @param {string} message - Info message
 */
export function displayInfo(message) {
  console.log(chalk.blue.bold("ℹ️  ") + chalk.blue(message));
}

/**
 * Display warning message
 * @param {string} message - Warning message
 */
export function displayWarning(message) {
  console.log(chalk.yellow.bold("⚠️  ") + chalk.yellow(message));
}

/**
 * Display file list
 * @param {Array} files - Array of file paths
 */
export function displayFileList(files) {
  console.log(chalk.bold.white("\n📁 Discovered .env files:"));
  console.log(chalk.gray("─".repeat(60)));
  files.forEach((file, index) => {
    console.log(chalk.cyan.bold(`  ${index + 1}.`) + chalk.white(` ${file}`));
  });
  console.log(chalk.gray("─".repeat(60)));
}
