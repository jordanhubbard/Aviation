import { manageApplicationLifecycle } from '@aviation/ai-explainer';
import { createApp } from "./app.js";
import { startScheduler, stopScheduler } from "./scheduler.js";
import { config } from "./config.js";
import { EventRepository } from "./db/repository.js";
import { logger } from "./logger.js";
import { createServer } from "http";
import { runRecentIngest } from "./ingest/ingestService.js";
import { installNodeProcessErrorReporting } from "@aviation/shared-sdk";
import { githubIssueCreator } from "./issues.js";
import { AccidentE2EManager } from './e2e/manager.js';
import { dirname, join } from 'node:path';

async function start() {
  try {
    installNodeProcessErrorReporting({
      service: "aviation-accident-tracker-backend",
      issueCreator: githubIssueCreator,
    });

    // Initialize database
    logger.info("Initializing database...", { path: config.databasePath });
    const repository = new EventRepository(config.databasePath);
    await repository.initialize();
    logger.info("Database initialized");

    // Create Express app
    const e2e = new AccidentE2EManager(process.env['AVIATION_E2E_SECRET'],
      join(dirname(config.databasePath), 'e2e'));
    let sweepTimer: ReturnType<typeof setInterval> | undefined;
    const sweeps = new Set<Promise<unknown>>();
    if (process.env['AVIATION_E2E_SECRET']) {
      await e2e.sweepExpired();
      sweepTimer = setInterval(() => {
        const pending = e2e.sweepExpired().catch(error => logger.error('E2E cleanup failed', error));
        sweeps.add(pending);
        void pending.finally(() => sweeps.delete(pending));
      }, 60 * 60 * 1000);
      sweepTimer.unref();
    }
    const app = createApp(repository, e2e);
    const port = config.port;
    const httpServer = createServer(app);
    httpServer.once('close', () => app.locals.explanation.close());

    // Start HTTP server
    httpServer.listen(port, () => {
      console.log(`✅ [accident-tracker] API listening on :${port}`);
      console.log(`   REST API: http://localhost:${port}/api`);
      console.log(`   GraphQL: http://localhost:${port}/graphql`);
      console.log(`   Health: http://localhost:${port}/health`);
    });

    let initialIngest: Promise<unknown> = Promise.resolve();
    // Start scheduler if enabled
    if (config.ingestion.enabled) {
      logger.info("Starting ingestion scheduler...");
      startScheduler(repository);
      initialIngest = runRecentIngest(repository).catch((error) => {
        logger.error(
          "Initial ingest failed",
          error instanceof Error ? error : new Error(String(error)),
        );
      });
    }

    void manageApplicationLifecycle('aviation-accident-tracker', async () => {
      app.locals.explanation.close();
      if (sweepTimer) clearInterval(sweepTimer);
      await Promise.all([stopScheduler(), initialIngest, ...sweeps,
        new Promise<void>((resolve, reject) => {
          httpServer.close(error => error ? reject(error) : resolve());
        })]);
      await Promise.all([e2e.close(), repository.close()]);
    });
  } catch (error) {
    logger.error(
      "Failed to start server",
      error instanceof Error ? error : new Error(String(error)),
    );

    const err = error instanceof Error ? error : new Error(String(error));
    await githubIssueCreator.createAutoFiledIssue({
      title: `[backend][startup] accident-tracker: ${err.message}`.slice(
        0,
        180,
      ),
      body: `Where: startup\n\nMessage:\n${err.message}\n\nStack:\n${err.stack ?? "(no stack)"}`,
      autoFiledContext: "backend failed to start",
    });
    process.exit(1);
  }
}

start();
