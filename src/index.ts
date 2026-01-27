#!/usr/bin/env node

import { Command } from "commander";
import inquirer from "inquirer";
import fs from "fs";
import chalk from "chalk";
import {
  discoverEnvFiles,
  parseEnvFile,
  appendKeyToFile,
  generateExample,
} from "./lib/parser.js";
import {
  compareEnvFiles,
  findMissingKeys,
  filterDifferences,
  filterBySearch,
} from "./lib/compare.js";
import {
  displayComparisonTable,
  displayError,
  displaySuccess,
  displayInfo,
  displayWarning,
  displayFileList,
} from "./lib/ui.js";
import {
  loadSchema,
  validateEnvFile,
  checkRequiredKeys,
  validateTypes,
} from "./lib/validator.js";
import { watchFiles, clearScreen } from "./lib/watcher.js";
import { analyzeForMerge, writeMergedFile } from "./lib/merger.js";

const program = new Command();

program
  .name("env-compare")
  .description(
    "A professional-grade CLI utility to manage, compare, and synchronize multiple .env files"
  )
  .version("1.0.0");

interface CompareOptions {
  filter?: string;
}

interface InitOptions {
  input: string;
  output: string;
}

interface ValidateOptions {
  schema: string;
}

interface MergeOptions {
  output: string;
}

/**
 * Default command: Compare .env files
 */
program
  .argument("[files...]", ".env files to compare")
  .option("-f, --filter <term>", "Filter keys by search term")
  .action(async (files: string[], options: CompareOptions) => {
    try {
      let envFiles: string[];

      if (files && files.length > 0) {
        // Use provided files
        envFiles = files;

        // Validate that files exist
        for (const file of envFiles) {
          if (!fs.existsSync(file)) {
            displayError(`File not found: ${file}`);
            process.exit(1);
          }
        }
      } else {
        // Auto-discover .env files
        envFiles = discoverEnvFiles(".");

        if (envFiles.length === 0) {
          displayError("No .env files found in current directory.");
          displayInfo(
            "Usage: env-compare [files...] or create .env files first."
          );
          process.exit(1);
        }

        displayInfo(`Auto-discovered ${envFiles.length} .env file(s)`);
      }

      if (envFiles.length < 2) {
        displayWarning(
          "Only one .env file found. Comparison requires at least 2 files."
        );
        displayInfo("Showing content of the file:");
      }

      displayFileList(envFiles);

      // Compare files
      let comparison = compareEnvFiles(envFiles);

      // Apply filter if provided
      if (options.filter) {
        comparison = filterBySearch(comparison, options.filter);
        displayInfo(
          `Filtered to ${comparison.keys.length} key(s) matching "${options.filter}"`
        );
      }

      displayComparisonTable(comparison);
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Sync command: Interactive "Make Same" sync engine
 */
program
  .command("sync")
  .description("Interactively synchronize .env files by choosing a master file")
  .argument("[files...]", ".env files to sync")
  .action(async (files: string[]) => {
    try {
      let envFiles: string[];

      if (files && files.length > 0) {
        envFiles = files;
        for (const file of envFiles) {
          if (!fs.existsSync(file)) {
            displayError(`File not found: ${file}`);
            process.exit(1);
          }
        }
      } else {
        envFiles = discoverEnvFiles(".");
        if (envFiles.length === 0) {
          displayError("No .env files found in current directory.");
          process.exit(1);
        }
      }

      if (envFiles.length < 2) {
        displayError("Sync requires at least 2 .env files.");
        process.exit(1);
      }

      displayFileList(envFiles);

      // Step 1: Choose master file
      const { masterFile } = await inquirer.prompt<{ masterFile: string }>([
        {
          type: "list",
          name: "masterFile",
          message: "🎯 Select the Source of Truth (Master) file:",
          choices: envFiles,
        },
      ]);

      displaySuccess(`Master file selected: ${masterFile}`);

      // Parse all files
      const comparison = compareEnvFiles(envFiles);
      const targetFiles = envFiles.filter((f) => f !== masterFile);

      // Find missing keys in each target file
      const missingKeys = findMissingKeys(
        comparison.filesData,
        masterFile,
        targetFiles
      );

      let totalAdded = 0;

      // Step 2-4: For each target file, prompt to add missing keys
      for (const targetFile of targetFiles) {
        const missing = missingKeys[targetFile];

        if (missing.length === 0) {
          displaySuccess(`${targetFile} is already in sync with master.`);
          continue;
        }

        console.log(`\n📝 ${targetFile} is missing ${missing.length} key(s):`);

        for (const key of missing) {
          const masterValue = comparison.filesData[masterFile].keyValues[key];

          const { shouldAdd } = await inquirer.prompt<{ shouldAdd: boolean }>([
            {
              type: "confirm",
              name: "shouldAdd",
              message: `Add ${key}="${masterValue}" to ${targetFile}?`,
              default: true,
            },
          ]);

          if (shouldAdd) {
            appendKeyToFile(targetFile, key, masterValue);
            displaySuccess(`Added ${key} to ${targetFile}`);
            totalAdded++;
          } else {
            displayInfo(`Skipped ${key}`);
          }
        }
      }

      console.log("\n" + "=".repeat(50));
      displaySuccess(`Sync complete! Added ${totalAdded} key(s) in total.`);
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Init command: Generate .env.example
 */
program
  .command("init")
  .description("Generate a sanitized .env.example from .env")
  .option("-i, --input <file>", "Input .env file", ".env")
  .option("-o, --output <file>", "Output .env.example file", ".env.example")
  .action(async (options: InitOptions) => {
    try {
      const inputFile = options.input;
      const outputFile = options.output;

      if (!fs.existsSync(inputFile)) {
        displayError(`Input file not found: ${inputFile}`);
        process.exit(1);
      }

      displayInfo(`Reading from: ${inputFile}`);

      const parsed = parseEnvFile(inputFile);
      const exampleContent = generateExample(parsed);

      fs.writeFileSync(outputFile, exampleContent, "utf-8");

      displaySuccess(`Generated ${outputFile} successfully!`);
      displayInfo(
        `All values have been stripped. Comments and structure preserved.`
      );
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Diff command: Show only differences
 */
program
  .command("diff")
  .description("Show only differences between .env files (hide matching keys)")
  .argument("[files...]", ".env files to compare")
  .action(async (files: string[]) => {
    try {
      let envFiles: string[];

      if (files && files.length > 0) {
        envFiles = files;
        for (const file of envFiles) {
          if (!fs.existsSync(file)) {
            displayError(`File not found: ${file}`);
            process.exit(1);
          }
        }
      } else {
        envFiles = discoverEnvFiles(".");
        if (envFiles.length === 0) {
          displayError("No .env files found in current directory.");
          process.exit(1);
        }
        displayInfo(`Auto-discovered ${envFiles.length} .env file(s)`);
      }

      if (envFiles.length < 2) {
        displayWarning("Diff requires at least 2 .env files.");
        process.exit(1);
      }

      displayFileList(envFiles);

      const comparison = compareEnvFiles(envFiles);
      const diffComparison = filterDifferences(comparison);

      if (diffComparison.keys.length === 0) {
        displaySuccess("All keys match across all files!");
      } else {
        displayInfo(
          `Showing ${diffComparison.keys.length} key(s) with differences`
        );
        displayComparisonTable(diffComparison);
      }
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Validate command: Validate against schema
 */
program
  .command("validate")
  .description("Validate .env file against a schema")
  .argument("<envFile>", ".env file to validate")
  .option(
    "-s, --schema <file>",
    "Schema file (.json, .yaml, or .yml)",
    ".env.schema.json"
  )
  .action(async (envFile: string, options: ValidateOptions) => {
    try {
      if (!fs.existsSync(envFile)) {
        displayError(`File not found: ${envFile}`);
        process.exit(1);
      }

      const schemaPath = options.schema;
      if (!fs.existsSync(schemaPath)) {
        displayError(`Schema file not found: ${schemaPath}`);
        process.exit(1);
      }

      displayInfo(`Validating ${envFile} against ${schemaPath}...`);

      const schema = loadSchema(schemaPath);
      const result = validateEnvFile(envFile, schema);

      // Check required keys
      const missingRequired = checkRequiredKeys(result.keyValues, schema);

      // Check types
      const typeErrors = validateTypes(result.keyValues, schema);

      // Display results
      console.log("\n" + "=".repeat(60));

      if (missingRequired.length > 0) {
        console.log(chalk.red.bold("\nMissing Required Keys:"));
        missingRequired.forEach((key) => {
          console.log(chalk.red(`  ❌ ${key}`));
        });
      }

      if (typeErrors.length > 0) {
        console.log(chalk.yellow.bold("\nType Validation Errors:"));
        typeErrors.forEach((err) => {
          console.log(
            chalk.yellow(
              `  ⚠️  ${err.key}: expected ${err.expected}, got ${err.actual}`
            )
          );
        });
      }

      if (result.errors.length > 0) {
        console.log(chalk.yellow.bold("\nSchema Validation Errors:"));
        result.errors.forEach((err) => {
          console.log(
            chalk.yellow(`  ⚠️  ${err.instancePath || "root"}: ${err.message}`)
          );
        });
      }

      console.log("\n" + "=".repeat(60));

      if (
        result.valid &&
        missingRequired.length === 0 &&
        typeErrors.length === 0
      ) {
        displaySuccess("Validation passed! All checks successful.");
      } else {
        displayError(
          `Validation failed with ${
            missingRequired.length + typeErrors.length + result.errors.length
          } error(s)`
        );
        process.exit(1);
      }
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Watch command: Live monitoring
 */
program
  .command("watch")
  .description("Watch .env files and show live comparison on changes")
  .argument("[files...]", ".env files to watch")
  .action(async (files: string[]) => {
    try {
      let envFiles: string[];

      if (files && files.length > 0) {
        envFiles = files;
        for (const file of envFiles) {
          if (!fs.existsSync(file)) {
            displayError(`File not found: ${file}`);
            process.exit(1);
          }
        }
      } else {
        envFiles = discoverEnvFiles(".");
        if (envFiles.length === 0) {
          displayError("No .env files found in current directory.");
          process.exit(1);
        }
      }

      if (envFiles.length < 2) {
        displayWarning("Watch requires at least 2 .env files.");
        process.exit(1);
      }

      // Initial comparison
      const displayComparison = () => {
        clearScreen();
        displayFileList(envFiles);
        const comparison = compareEnvFiles(envFiles);
        displayComparisonTable(comparison);
        console.log(chalk.gray("\n⏳ Watching for changes..."));
      };

      displayComparison();

      // Watch for changes
      const watcher = watchFiles(envFiles, () => {
        displayComparison();
      });

      // Handle graceful shutdown
      process.on("SIGINT", () => {
        console.log(chalk.yellow("\n\n👋 Stopping watch mode..."));
        watcher.close();
        process.exit(0);
      });
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Merge command: Merge multiple .env files
 */
program
  .command("merge")
  .description("Merge multiple .env files with interactive conflict resolution")
  .argument("<files...>", ".env files to merge (at least 2)")
  .option("-o, --output <file>", "Output file", ".env.merged")
  .action(async (files: string[], options: MergeOptions) => {
    try {
      if (files.length < 2) {
        displayError("Merge requires at least 2 files.");
        process.exit(1);
      }

      // Validate files exist
      for (const file of files) {
        if (!fs.existsSync(file)) {
          displayError(`File not found: ${file}`);
          process.exit(1);
        }
      }

      displayInfo(`Analyzing ${files.length} files for merge...`);

      const { conflicts, agreed } = analyzeForMerge(files);

      displaySuccess(`Found ${agreed.length} agreed key(s)`);

      if (conflicts.length > 0) {
        displayWarning(`Found ${conflicts.length} conflict(s) to resolve`);

        const resolved: { key: string; value: string }[] = [];

        for (const conflict of conflicts) {
          console.log(
            chalk.yellow(`\n⚠️  Conflict for key: ${chalk.bold(conflict.key)}`)
          );

          const choices = conflict.values
            .filter((v) => v.value !== undefined)
            .map((v) => ({
              name: `${v.file}: ${v.value}`,
              value: v.value,
            }));

          choices.push({
            name: "Enter custom value",
            value: "__custom__",
          });

          const { selectedValue } = await inquirer.prompt<{
            selectedValue: string;
          }>([
            {
              type: "list",
              name: "selectedValue",
              message: `Choose value for ${conflict.key}:`,
              choices,
            },
          ]);

          let finalValue = selectedValue;

          if (selectedValue === "__custom__") {
            const { customValue } = await inquirer.prompt<{
              customValue: string;
            }>([
              {
                type: "input",
                name: "customValue",
                message: `Enter value for ${conflict.key}:`,
              },
            ]);
            finalValue = customValue;
          }

          resolved.push({ key: conflict.key, value: finalValue });
        }

        // Combine agreed and resolved
        const merged = [...agreed, ...resolved];

        // Write output
        writeMergedFile(options.output, merged);

        displaySuccess(`Merged ${merged.length} key(s) to ${options.output}`);
      } else {
        writeMergedFile(options.output, agreed);
        displaySuccess(
          `No conflicts! Merged ${agreed.length} key(s) to ${options.output}`
        );
      }
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

program.parse();
