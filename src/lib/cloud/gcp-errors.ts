import chalk from 'chalk';

/**
 * GCP Error types and their solutions
 */
interface GCPErrorSolution {
  title: string;
  description: string;
  solutions: string[];
}

/**
 * Parse GCP error and provide helpful suggestions
 */
export function handleGCPError(error: Error): never {
  const errorMessage = error.message.toLowerCase();
  
  console.log('\n' + chalk.red('━'.repeat(60)));
  console.log(chalk.red.bold('❌ GCP Error'));
  console.log(chalk.red('━'.repeat(60)));

  let solution: GCPErrorSolution | null = null;

  // Authentication errors
  if (errorMessage.includes('invalid_grant') || errorMessage.includes('invalid_rapt')) {
    solution = {
      title: '🔐 Authentication Error',
      description: 'Your GCP credentials are invalid or expired.',
      solutions: [
        'Run: gcloud auth application-default login',
        'Or provide a service account key: --key-file /path/to/key.json',
        'Make sure you have the correct permissions',
      ],
    };
  }
  // API not enabled
  else if (errorMessage.includes('api has not been used') || errorMessage.includes('api is not enabled')) {
    solution = {
      title: '🔌 API Not Enabled',
      description: 'Secret Manager API is not enabled for this project.',
      solutions: [
        'Enable the API with:',
        '  gcloud services enable secretmanager.googleapis.com --project=YOUR_PROJECT_ID',
        'Or visit: https://console.cloud.google.com/apis/library/secretmanager.googleapis.com',
      ],
    };
  }
  // Permission denied
  else if (errorMessage.includes('permission denied') || errorMessage.includes('forbidden') || errorMessage.includes('403')) {
    solution = {
      title: '🚫 Permission Denied',
      description: 'You don\'t have permission to access Secret Manager.',
      solutions: [
        'Grant Secret Manager permissions to your account:',
        '  gcloud projects add-iam-policy-binding PROJECT_ID \\',
        '    --member="user:YOUR_EMAIL" \\',
        '    --role="roles/secretmanager.admin"',
        'Or use a service account with proper permissions',
      ],
    };
  }
  // Project not found
  else if (errorMessage.includes('project not found') || errorMessage.includes('404')) {
    solution = {
      title: '📁 Project Not Found',
      description: 'The specified GCP project does not exist or you don\'t have access.',
      solutions: [
        'Verify your project ID is correct',
        'List your projects with: gcloud projects list',
        'Make sure you have access to the project',
      ],
    };
  }
  // Network/connection errors
  else if (errorMessage.includes('enotfound') || errorMessage.includes('network') || errorMessage.includes('timeout')) {
    solution = {
      title: '🌐 Network Error',
      description: 'Unable to connect to GCP.',
      solutions: [
        'Check your internet connection',
        'Verify you can access: https://secretmanager.googleapis.com',
        'Check firewall/proxy settings',
      ],
    };
  }
  // Key file errors
  else if (errorMessage.includes('enoent') || errorMessage.includes('no such file')) {
    solution = {
      title: '🔑 Key File Not Found',
      description: 'The service account key file was not found.',
      solutions: [
        'Verify the path to your key file is correct',
        'Download a key file from GCP Console',
        'Or use Application Default Credentials instead',
      ],
    };
  }

  // Display the solution
  if (solution) {
    console.log(chalk.yellow(`\n${solution.title}`));
    console.log(chalk.gray(solution.description));
    console.log(chalk.white('\n💡 Suggested solutions:\n'));
    
    solution.solutions.forEach((sol, index) => {
      if (sol.startsWith('  ')) {
        // Indented command
        console.log(chalk.cyan(sol));
      } else {
        console.log(chalk.white(`  ${index + 1}. ${sol}`));
      }
    });
  } else {
    // Generic error
    console.log(chalk.yellow('\n⚠️  Unknown Error'));
    console.log(chalk.gray('Raw error message:'));
    console.log(chalk.gray(error.message));
    
    console.log(chalk.white('\n💡 General troubleshooting:\n'));
    console.log(chalk.white('  1. Check your GCP authentication'));
    console.log(chalk.white('  2. Verify Secret Manager API is enabled'));
    console.log(chalk.white('  3. Confirm you have the right permissions'));
    console.log(chalk.white('  4. Check the project ID is correct'));
  }

  console.log(chalk.red('\n' + '━'.repeat(60)));
  
  // Additional help
  console.log(chalk.gray('\n📚 Need more help?'));
  console.log(chalk.gray('   GCP Secret Manager: https://cloud.google.com/secret-manager/docs'));
  console.log(chalk.gray('   Authentication: https://cloud.google.com/docs/authentication\n'));

  process.exit(1);
}

/**
 * Check authentication before making GCP calls
 */
export function displayAuthenticationHelp(): void {
  console.log(chalk.cyan('\n━'.repeat(60)));
  console.log(chalk.cyan.bold('🔐 GCP Authentication Required'));
  console.log(chalk.cyan('━'.repeat(60)));
  
  console.log(chalk.white('\nTo authenticate with GCP, choose one method:\n'));
  
  console.log(chalk.yellow('Option 1: Application Default Credentials'));
  console.log(chalk.gray('  Run: ') + chalk.cyan('gcloud auth application-default login'));
  console.log(chalk.gray('  This will open a browser for authentication\n'));
  
  console.log(chalk.yellow('Option 2: Service Account Key File'));
  console.log(chalk.gray('  Add to command: ') + chalk.cyan('--key-file /path/to/service-account.json'));
  console.log(chalk.gray('  Download from: GCP Console → IAM & Admin → Service Accounts\n'));
  
  console.log(chalk.yellow('Option 3: Environment Variable'));
  console.log(chalk.gray('  Set: ') + chalk.cyan('export GOOGLE_APPLICATION_CREDENTIALS="/path/to/key.json"'));
  
  console.log(chalk.cyan('\n' + '━'.repeat(60) + '\n'));
}
