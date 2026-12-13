import app from './app.js';
import { config, validateProductionSecrets, validateSecurityFlags } from './config/env.js';
import { runMigrations } from './db/migrate.js';
import { startFitnessScheduler } from './services/fitnessSchedulerService.js';

export async function startServer() {
  try {
    validateSecurityFlags(process.env);
    validateProductionSecrets(process.env);

    // Run database migrations on boot
    await runMigrations();

    startFitnessScheduler();

    app.listen(config.port, () => {
      console.log(`=======================================================`);
      console.log(`🚀 SmartBite Backend API is running on port ${config.port}`);
      console.log(`📍 Environment: ${config.nodeEnv}`);
      console.log(`💳 Payment Gateway: Razorpay (Simulated/Live ready)`);
      console.log(`🌍 Health Check: http://localhost:${config.port}/api/health`);
      console.log(`=======================================================`);
    });
  } catch (error) {
    console.error('Fatal startup error:', error);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  startServer();
}
