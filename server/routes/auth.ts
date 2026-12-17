import type {
  AuthCheckResponse,
  AuthMeResponse,
  AuthUserResponse,
  LandingPagePreference,
  LoginResponse,
} from "@peek/shared-types";
import { isManagedSection } from "@peek/shared-types";
import bcrypt from "bcryptjs";
import type { Response } from "express";
import express from "express";
import {
  checkAccountLockout,
  clearFailedAttempts,
  recordFailedAttempt,
} from "../middleware/accountLockout.js";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import {
  USERNAME_MAX_LENGTH,
  authenticate,
  generateToken,
  setTokenCookie,
  tokenCookieOptions,
} from "../middleware/auth.js";
import { authRateLimiter } from "../middleware/rateLimiter.js";
import prisma from "../prisma/singleton.js";
import { setUserPassword } from "../services/PasswordService.js";
import rankingComputeService from "../services/RankingComputeService.js";
import { getBasePath } from "../utils/basePath.js";
import { validatePassword } from "../utils/passwordValidation.js";
import { recoveryKeyMatches } from "../utils/recoveryKey.js";
import { authenticated } from "../utils/routeHelpers.js";

const router = express.Router();

/** The identity the client holds for the signed-in user, and nothing else */
const toAuthUser = (user: {
  id: number;
  username: string;
  role: string;
  setupCompleted?: boolean;
  hiddenSections?: unknown;
  sectionOrder?: unknown;
}): AuthUserResponse => ({
  id: user.id,
  username: user.username,
  role: user.role,
  setupCompleted: user.setupCompleted ?? false,
  ...(user.role !== "ADMIN" && Array.isArray(user.sectionOrder)
    ? { sectionOrder: user.sectionOrder.filter(isManagedSection) }
    : {}),
  ...(user.role !== "ADMIN" && Array.isArray(user.hiddenSections)
    ? { hiddenSections: user.hiddenSections.filter(isManagedSection) }
    : {}),
});

// Login endpoint
router.post("/login", authRateLimiter, async (req, res) => {
  const { username, password } = req.body as {
    username: unknown;
    password: unknown;
  };

  if (
    typeof username !== "string" ||
    typeof password !== "string" ||
    !username ||
    !password ||
    username.length > USERNAME_MAX_LENGTH
  ) {
    res.status(400).json({ error: "Username and password are required" });
    return;
  }

  // Lockout is per username and client address
  const clientIp = req.ip ?? req.socket.remoteAddress ?? "unknown";

  // Check if account is locked out
  const lockoutStatus = checkAccountLockout(username, clientIp);
  if (lockoutStatus.locked) {
    const retryAfterSeconds = Math.ceil(
      (lockoutStatus.remainingMs ?? 0) / 1000
    );
    res.setHeader("Retry-After", retryAfterSeconds.toString());
    res.status(423).json({
      error: "Account temporarily locked due to too many failed attempts",
      retryAfterSeconds,
    });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      password: true,
      role: true,
      landingPagePreference: true,
      setupCompleted: true,
      hiddenSections: true,
      sectionOrder: true,
    },
  });

  if (!user) {
    recordFailedAttempt(username, clientIp);
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  const validPassword = await bcrypt.compare(password, user.password);
  if (!validPassword) {
    recordFailedAttempt(username, clientIp);
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }

  // Clear failed attempts on successful login
  clearFailedAttempts(username, clientIp);

  // A password sign-in: the token's authTime starts the 30-day session
  const token = generateToken({
    id: user.id,
    username: user.username,
    role: user.role,
  });

  // Set HTTP-only cookie
  setTokenCookie(res, token);

  // Rankings over an hour old are recomputed in the background
  void rankingComputeService.ensureFresh(user.id);

  const body: LoginResponse = {
    success: true,
    user: toAuthUser(user),
    landingPagePreference:
      (user.landingPagePreference as LandingPagePreference | null) ?? {
        pages: ["home"],
        randomize: false,
      },
  };
  res.json(body);
});

// Logout endpoint
router.post("/logout", (req, res) => {
  res.clearCookie("token", tokenCookieOptions());
  if (getBasePath()) {
    // A cookie set before BASE_PATH was enabled sits on Path=/ and is still
    // sent to the prefix on the same host
    res.clearCookie("token", { ...tokenCookieOptions(), path: "/" });
  }
  res.json({ success: true, message: "Logged out successfully" });
});

// Get current user
router.get(
  "/me",
  authenticate,
  authenticated((req: AuthenticatedRequest, res: Response) => {
    const body: AuthMeResponse = { user: toAuthUser(req.user) };
    res.json(body);
  })
);

// Check if authenticated
router.get(
  "/check",
  authenticate,
  authenticated((req: AuthenticatedRequest, res: Response) => {
    const body: AuthCheckResponse = {
      authenticated: true,
      user: toAuthUser(req.user),
    };
    res.json(body);
  })
);

// Forgot password - check username and get recovery method
router.post("/forgot-password/init", authRateLimiter, async (req, res) => {
  const { username } = req.body as { username: unknown };

  if (
    typeof username !== "string" ||
    !username ||
    username.length > USERNAME_MAX_LENGTH
  ) {
    res.status(400).json({ error: "Username is required" });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, recoveryKeyHash: true },
  });

  if (!user) {
    // Don't reveal if user exists
    res.json({ hasRecoveryKey: false });
    return;
  }

  res.json({ hasRecoveryKey: !!user.recoveryKeyHash });
});

// Forgot password - verify recovery key and set new password
router.post("/forgot-password/reset", authRateLimiter, async (req, res) => {
  const { username, recoveryKey, newPassword } = req.body as {
    username: unknown;
    recoveryKey: unknown;
    newPassword: unknown;
  };

  if (
    typeof username !== "string" ||
    typeof recoveryKey !== "string" ||
    typeof newPassword !== "string" ||
    !username ||
    !recoveryKey ||
    !newPassword ||
    username.length > USERNAME_MAX_LENGTH
  ) {
    res.status(400).json({ error: "All fields are required" });
    return;
  }

  const passwordValidation = validatePassword(newPassword);
  if (!passwordValidation.valid) {
    res.status(400).json({ error: passwordValidation.errors.join(". ") });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, recoveryKeyHash: true },
  });

  // Compared by hash: dashes and case in the input don't matter
  if (
    !user?.recoveryKeyHash ||
    !recoveryKeyMatches(recoveryKey, user.recoveryKeyHash)
  ) {
    res.status(401).json({ error: "Invalid username or recovery key" });
    return;
  }

  // Also signs out every existing session of this user
  await setUserPassword(user.id, newPassword);

  res.json({ success: true });
});

export default router;
