import chokidar from "chokidar";
import chalk from "chalk";

/**
 * Watch files and trigger callback on changes
 * @param {Array} filePaths - Files to watch
 * @param {Function} onChange - Callback when file changes
 * @returns {Object} Watcher instance
 */
export function watchFiles(filePaths, onChange) {
  const watcher = chokidar.watch(filePaths, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 500,
      pollInterval: 100,
    },
  });

  watcher.on("change", (path) => {
    console.log(chalk.blue(`\n📝 File changed: ${path}`));
    onChange(path);
  });

  watcher.on("error", (error) => {
    console.error(chalk.red(`Watcher error: ${error.message}`));
  });

  return watcher;
}

/**
 * Clear console screen
 */
export function clearScreen() {
  console.clear();
  console.log(chalk.cyan("━".repeat(60)));
  console.log(chalk.bold.white("  🔄 WATCH MODE - Monitoring for changes..."));
  console.log(chalk.gray("  Press Ctrl+C to stop"));
  console.log(chalk.cyan("━".repeat(60)));
}
