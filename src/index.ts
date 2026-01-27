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
import { GCPSecretManager, writeSecretsToFile } from "./lib/cloud/gcp.js";
import { getExporter } from "./lib/export.js";
import { extractKeyValues } from "./lib/parser.js";

const program = new Command();

program
  .name("env-compare")
  .description(
    "A professional-grade CLI utility to manage, compare, and synchronize multiple .env files"
  )
  .version("2.1.0");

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

interface GCPPullOptions {
  projectId: string;
  keyFile?: string;
  filter?: string;
  output: string;
}

interface GCPPushOptions {
  projectId: string;
  keyFile?: string;
  dryRun?: boolean;
}

interface GCPSyncOptions {
  projectId: string;
  keyFile?: string;
}

interface GCPListOptions {
  projectId: string;
  keyFile?: string;
}

interface ExportCommandOptions {
  format: string;
  output?: string;
  name?: string;
  namespace?: string;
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

/**
 * GCP Pull command: Pull secrets from GCP Secret Manager
 */
program
  .command("gcp-pull")
  .description("Pull secrets from GCP Secret Manager")
  .requiredOption("--project-id <id>", "GCP Project ID")
  .option("--key-file <path>", "Path to service account key file")
  .option("--filter <prefix>", "Filter secrets by name prefix")
  .option("-o, --output <file>", "Output file", ".env.gcp")
  .action(async (options: GCPPullOptions) => {
    try {
      displayInfo(`Pulling secrets from GCP project: ${options.projectId}...`);

      const gcpManager = new GCPSecretManager({
        projectId: options.projectId,
        keyFile: options.keyFile,
        filter: options.filter,
      });

      const secrets = await gcpManager.pull(options.filter);
      const count = Object.keys(secrets).length;

      if (count === 0) {
        displayWarning("No secrets found matching the criteria.");
        return;
      }

      writeSecretsToFile(secrets, options.output);
      displaySuccess(`Pulled ${count} secret(s) to ${options.output}`);
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * GCP Push command: Push .env file to GCP Secret Manager
 */
program
  .command("gcp-push")
  .description("Push .env file to GCP Secret Manager")
  .argument("<envFile>", ".env file to push")
  .requiredOption("--project-id <id>", "GCP Project ID")
  .option("--key-file <path>", "Path to service account key file")
  .option("--dry-run", "Show what would be changed without making changes")
  .action(async (envFile: string, options: GCPPushOptions) => {
    try {
      if (!fs.existsSync(envFile)) {
        displayError(`File not found: ${envFile}`);
        process.exit(1);
      }

      const parsed = parseEnvFile(envFile);
      const envData = extractKeyValues(parsed);
      const count = Object.keys(envData).length;

      displayInfo(
        `${options.dryRun ? '[DRY RUN] ' : ''}Pushing ${count} secret(s) to GCP project: ${options.projectId}...`
      );

      const gcpManager = new GCPSecretManager({
        projectId: options.projectId,
        keyFile: options.keyFile,
      });

      const updated = await gcpManager.push(envData, options.dryRun || false);

      if (options.dryRun) {
        displaySuccess(`[DRY RUN] Would update ${updated.length} secret(s)`);
      } else {
        displaySuccess(`Successfully pushed ${updated.length} secret(s) to GCP`);
      }
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * GCP Sync command: Sync local .env with GCP Secret Manager
 */
program
  .command("gcp-sync")
  .description("Sync local .env file with GCP Secret Manager")
  .argument("<envFile>", ".env file to sync")
  .requiredOption("--project-id <id>", "GCP Project ID")
  .option("--key-file <path>", "Path to service account key file")
  .action(async (envFile: string, options: GCPSyncOptions) => {
    try {
      if (!fs.existsSync(envFile)) {
        displayError(`File not found: ${envFile}`);
        process.exit(1);
      }

      displayInfo(`Syncing ${envFile} with GCP project: ${options.projectId}...`);

      const gcpManager = new GCPSecretManager({
        projectId: options.projectId,
        keyFile: options.keyFile,
      });

      const result = await gcpManager.sync(envFile);

      console.log("\n" + "=".repeat(60));
      console.log(chalk.bold.white("📊 SYNC RESULTS"));
      console.log("=".repeat(60));

      if (result.added.length > 0) {
        console.log(chalk.green.bold(`\n✅ To be added to GCP (${result.added.length}):`));
        result.added.forEach((key) => console.log(chalk.green(`  - ${key}`)));
      }

      if (result.deleted.length > 0) {
        console.log(chalk.yellow.bold(`\n⚠️  Extra in GCP (${result.deleted.length}):`));
        result.deleted.forEach((key) => console.log(chalk.yellow(`  - ${key}`)));
      }

      if (result.conflicts.length > 0) {
        console.log(chalk.red.bold(`\n❌ Conflicts (${result.conflicts.length}):`));
        result.conflicts.forEach((conflict) => {
          console.log(chalk.red(`  - ${conflict.key}:`));
          console.log(chalk.gray(`    Local:  ${conflict.localValue}`));
          console.log(chalk.gray(`    GCP:    ${conflict.cloudValue}`));
        });
      }

      if (result.added.length === 0 && result.deleted.length === 0 && result.conflicts.length === 0) {
        displaySuccess("\n✨ Everything is in sync!");
      }

      console.log("\n" + "=".repeat(60));
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * GCP List command: List secrets in GCP Secret Manager
 */
program
  .command("gcp-list")
  .description("List all secrets in GCP Secret Manager")
  .requiredOption("--project-id <id>", "GCP Project ID")
  .option("--key-file <path>", "Path to service account key file")
  .action(async (options: GCPListOptions) => {
    try {
      displayInfo(`Listing secrets in GCP project: ${options.projectId}...`);

      const gcpManager = new GCPSecretManager({
        projectId: options.projectId,
        keyFile: options.keyFile,
      });

      const secrets = await gcpManager.list();

      if (secrets.length === 0) {
        displayWarning("No secrets found in the project.");
        return;
      }

      console.log("\n" + "=".repeat(60));
      console.log(chalk.bold.white(`📋 SECRETS (${secrets.length})`));
      console.log("=".repeat(60));

      secrets.forEach((secret, index) => {
        console.log(chalk.cyan(`\n${index + 1}. ${chalk.bold(secret.name)}`));
        console.log(chalk.gray(`   Created: ${secret.createTime}`));
      });

      console.log("\n" + "=".repeat(60));
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

/**
 * Export command: Export .env to various formats
 */
program
  .command("export")
  .description("Export .env file to various formats")
  .argument("<envFile>", ".env file to export")
  .requiredOption("--format <format>", "Export format (docker-compose|k8s-config|k8s-secret|json|yaml|terraform)")
  .option("-o, --output <file>", "Output file")
  .option("--name <name>", "Resource name for export")
  .option("--namespace <namespace>", "Kubernetes namespace (for k8s formats)")
  .action(async (envFile: string, options: ExportCommandOptions) => {
    try {
      if (!fs.existsSync(envFile)) {
        displayError(`File not found: ${envFile}`);
        process.exit(1);
      }

      const validFormats = ['docker-compose', 'k8s-config', 'k8s-secret', 'json', 'yaml', 'terraform'];
      if (!validFormats.includes(options.format)) {
        displayError(`Invalid format. Valid formats: ${validFormats.join(', ')}`);
        process.exit(1);
      }

      displayInfo(`Exporting ${envFile} to ${options.format} format...`);

      const parsed = parseEnvFile(envFile);
      const envData = extractKeyValues(parsed);

      const exporter = getExporter(options.format);
      const output = exporter.export(envData, {
        format: options.format as any,
        outputFile: options.output,
        resourceName: options.name,
        namespace: options.namespace,
      });

      if (options.output) {
        fs.writeFileSync(options.output, output, 'utf-8');
        displaySuccess(`Exported to ${options.output}`);
      } else {
        console.log("\n" + "=".repeat(60));
        console.log(output);
        console.log("=".repeat(60));
      }
    } catch (error) {
      const err = error as Error;
      displayError(err.message);
      process.exit(1);
    }
  });

program.parse();

