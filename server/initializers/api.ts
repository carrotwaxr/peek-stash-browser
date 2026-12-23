import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { getClipsForScene } from "../controllers/clips.js";
import {
  proxyClipPreview,
  proxyImage,
  proxyScenePreview,
  proxySceneWebp,
  proxyStashMedia,
} from "../controllers/proxy.js";
import * as statsController from "../controllers/stats.js";
import {
  authenticate,
  requireAdmin,
  requireCacheReady,
} from "../middleware/auth.js";
import { errorHandler } from "../middleware/errorHandler.js";
import { requestTimeZone } from "../middleware/requestTimeZone.js";
import {
  isSignedMediaRequest,
  signedMediaCors,
} from "../middleware/signedMediaCors.js";
import authRoutes from "../routes/auth.js";
import brandingRoutes from "../routes/branding.js";
import carouselRoutes from "../routes/carousel.js";
import clipsRoutes from "../routes/clips.js";
import customThemeRoutes from "../routes/customTheme.js";
import databaseBackupRoutes from "../routes/databaseBackup.js";
import downloadRoutes from "../routes/download.js";
import exclusionsRoutes from "../routes/exclusions.js";
import groupRoutes from "../routes/groups.js";
import imageViewHistoryRoutes from "../routes/imageViewHistory.js";
import libraryClipsRoutes from "../routes/library/clips.js";
import libraryCountsRoutes from "../routes/library/counts.js";
import libraryGalleriesRoutes from "../routes/library/galleries.js";
import libraryGroupsRoutes from "../routes/library/groups.js";
import libraryImagesRoutes from "../routes/library/images.js";
import libraryPerformersRoutes from "../routes/library/performers.js";
import libraryReadyRoutes from "../routes/library/ready.js";
import libraryScenesRoutes from "../routes/library/scenes.js";
import libraryStudiosRoutes from "../routes/library/studios.js";
import libraryTagsRoutes from "../routes/library/tags.js";
import mergeReconciliationRoutes from "../routes/mergeReconciliation.js";
import playlistRoutes from "../routes/playlist.js";
import ratingsRoutes from "../routes/ratings.js";
import serverThemeRoutes from "../routes/serverTheme.js";
import setupRoutes from "../routes/setup.js";
import syncRoutes from "../routes/sync.js";
import timelineRoutes from "../routes/timeline.js";
import userRoutes from "../routes/user.js";
import userStatsRoutes from "../routes/userStats.js";
import videoRoutes from "../routes/video.js";
import watchHistoryRoutes from "../routes/watchHistory.js";
import { logger } from "../utils/logger.js";
import { authenticated, libraryHandler } from "../utils/routeHelpers.js";
import { getBuildDate, getServerVersion } from "../utils/serverVersion.js";
import { resolveTrustProxy } from "../utils/trustProxy.js";

export const setupAPI = () => {
  const app = express();

  // Trust the image's own nginx (a loopback hop) and TRUST_PROXY more hops,
  // so rate limiting and lockout see each visitor's address
  app.set("trust proxy", resolveTrustProxy(process.env.TRUST_PROXY));

  // Signed media (a Cast receiver's stream, caption and poster) gets `*` and
  // no credentials; the credentialed cors() below must not see it, or it
  // would add Access-Control-Allow-Credentials and replace `*`
  app.use(signedMediaCors);
  const corsMiddleware = cors({
    credentials: true,
    origin: ["http://localhost:5173", "http://localhost:6969"], // Add your client URLs
  });
  app.use((req, res, next) => {
    if (isSignedMediaRequest(req)) {
      next();
      return;
    }
    corsMiddleware(req, res, next);
  });
  app.use(express.json()); // Add JSON body parsing for POST/PUT requests
  app.use(cookieParser()); // Parse cookies for JWT
  // The viewer's time zone (X-Peek-Time-Zone, else UTC) on every API request
  app.use("/api", requestTimeZone);

  // Health check (no auth). Proves Node answers through nginx and nothing
  // more: no database query, per the homelab health-check convention.
  app.get("/api/health", (req, res) => {
    res.json({
      status: "healthy",
      version: getServerVersion(),
      buildDate: getBuildDate(),
      timestamp: new Date().toISOString(),
    });
  });

  // Version endpoint (no auth required)
  app.get("/api/version", (req, res) => {
    res.json({ server: getServerVersion(), buildDate: getBuildDate() });
  });

  // Server stats endpoint (admin only - authenticated)
  app.get("/api/stats", authenticate, requireAdmin, statsController.getStats);

  // Refresh cache endpoint (admin only)
  app.post(
    "/api/stats/refresh-cache",
    authenticate,
    requireAdmin,
    statsController.refreshCache
  );

  // Media proxies require a Peek session; per-entity access in the handler
  app.use("/api/proxy", authenticate);

  // Media proxy (requires a Peek session; per-entity access in the handler)
  app.get("/api/proxy/stash", authenticated(proxyStashMedia));

  // Scene preview proxy routes (requires a Peek session; per-entity access in the handler)
  app.get("/api/proxy/scene/:id/preview", authenticated(proxyScenePreview));
  app.get("/api/proxy/scene/:id/webp", authenticated(proxySceneWebp));

  // Image proxy route (requires a Peek session; per-entity access in the handler)
  app.get("/api/proxy/image/:imageId/:type", authenticated(proxyImage));

  // Clip preview proxy route (requires a Peek session; per-entity access in the handler)
  app.get("/api/proxy/clip/:id/preview", authenticated(proxyClipPreview));

  // Public authentication routes (no auth required for these)
  app.use("/api/auth", authRoutes);

  // Setup wizard routes (mixed - some public for initial setup, some protected for settings)
  app.use("/api/setup", setupRoutes);

  // Sync routes (protected - admin only for triggering syncs)
  app.use("/api/sync", syncRoutes);

  // Exclusion routes (protected - admin only for recomputing exclusions)
  app.use("/api/exclusions", exclusionsRoutes);

  // Merge reconciliation routes (admin only)
  app.use("/api/admin", mergeReconciliationRoutes);

  // Database backup routes (admin only)
  app.use("/api/admin", databaseBackupRoutes);

  // User settings routes (protected)
  app.use("/api/user", userRoutes);

  // User group routes (protected, mostly admin only)
  app.use("/api/groups", groupRoutes);

  // Playlist routes (protected)
  app.use("/api/playlists", playlistRoutes);

  // Download routes (protected)
  app.use("/api/downloads", downloadRoutes);

  // Custom carousel routes (protected)
  app.use("/api/carousels", carouselRoutes);

  // Watch history routes (protected)
  app.use("/api/watch-history", watchHistoryRoutes);

  // User stats routes (protected)
  app.use("/api/user-stats", userStatsRoutes);

  // Image view history routes (protected)
  app.use("/api/image-view-history", imageViewHistoryRoutes);

  // Rating and favorite routes (protected)
  app.use("/api/ratings", ratingsRoutes);

  // Custom theme routes (protected)
  app.use("/api/themes/custom", customThemeRoutes);

  // Server default theme (admin)
  app.use("/api/themes/default", serverThemeRoutes);
  app.use("/api/branding", brandingRoutes);

  // Timeline routes (date distribution)
  app.use("/api/timeline", timelineRoutes);

  // Clips routes (protected)
  app.use("/api/clips", clipsRoutes);

  // Scene clips endpoint (get clips for a specific scene)
  app.get(
    "/api/scenes/:id/clips",
    authenticate,
    requireCacheReady,
    libraryHandler(getClipsForScene)
  );

  // Whether the user's library can be shown yet (the client's re-check while
  // the library routes answer 503 ready:false). Before the entity routers,
  // each of which runs authenticate on every request that enters it
  app.use("/api/library", libraryReadyRoutes);

  // Library routes (all entities)
  app.use("/api/library", libraryScenesRoutes);
  app.use("/api/library", libraryPerformersRoutes);
  app.use("/api/library", libraryStudiosRoutes);
  app.use("/api/library", libraryTagsRoutes);
  app.use("/api/library", libraryGroupsRoutes);
  app.use("/api/library", libraryGalleriesRoutes);
  app.use("/api/library", libraryImagesRoutes);
  app.use("/api/library", libraryClipsRoutes);
  // Count-only list requests (the filter sheet)
  app.use("/api/library", libraryCountsRoutes);

  // Video routes (playback, sessions, HLS streaming)
  app.use("/api", videoRoutes);

  // Centralized error handler — MUST be registered after all routes
  app.use(errorHandler);

  return app;
};

/**
 * Start the API server on the specified port.
 * Separated from setupAPI() to allow integration tests to start on a different port.
 *
 * No listen callback: Express 5 hands it a listen error (a port in use) as an
 * argument, which would log "Server is running" for a server that is not.
 * Without one the error is emitted on the returned server: uncaught, it ends
 * the process; the integration setup listens for it.
 */
export const startServer = (
  app: ReturnType<typeof setupAPI>,
  port: number = 8000
) => {
  const server = app.listen(port);
  server.once("listening", () => {
    logger.info("Server is running", {
      url: `http://localhost:${port}`,
      transcodingSystem: "session-based",
    });
  });
  return server;
};
