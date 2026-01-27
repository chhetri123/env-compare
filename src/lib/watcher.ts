import chokidar, { FSWatcher } from "chokidar";
import chalk from "chalk";

/**
 * Watch files and trigger callback on changes
 * @param filePaths - Files to watch
 * @param onChange - Callback when file changes
 * @returns Watcher instance
 */
export function watchFiles(
  filePaths: string[],
  onChange: (path: string) => void
): FSWatcher {
  const watcher = chokidar.watch(filePaths, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 500,
      pollInterval: 100,
    },
  });

  watcher.on("change", (path: string) => {
    console.log(chalk.blue(`\nFile changed: ${path}`));
    onChange(path);
  });

  watcher.on("error", (error: Error) => {
    console.error(chalk.red(`Watcher error: ${error.message}`));
  });

  return watcher;
}

/**
 * Clear console screen
 */
export function clearScreen(): void {
  console.clear();
  console.log(chalk.cyan("━".repeat(60)));
  console.log(chalk.bold.white("  🔄 WATCH MODE - Monitoring for changes..."));
  console.log(chalk.gray("  Press Ctrl+C to stop"));
  console.log(chalk.cyan("━".repeat(60)));
}
