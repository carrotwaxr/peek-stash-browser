import {
  BRANDING_LOGO_MAX_BYTES,
  BRANDING_NAME_MAX_LENGTH,
  type ServerBranding,
} from "@peek/shared-types/branding.js";
import express from "express";
import { authenticate, requireAdmin } from "../middleware/auth.js";
import prisma from "../prisma/singleton.js";

const router = express.Router();
const brandingFields = { displayName: true, logo: true } as const;

function isSupportedLogo(logo: string): boolean {
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(logo);
  if (!match) return false;
  const [, format, encoded = ""] = match;
  const bytes = Buffer.from(encoded, "base64");
  if (
    bytes.length > BRANDING_LOGO_MAX_BYTES ||
    bytes.toString("base64") !== encoded
  ) {
    return false;
  }

  switch (format) {
    case "png":
      return bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    case "jpeg":
      return bytes.subarray(0, 3).toString("hex") === "ffd8ff";
    case "webp":
      return (
        bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
      );
    case undefined:
    default:
      return false;
  }
}

// The login page needs branding before the viewer has a session.
router.get("/", async (_req, res) => {
  const branding = await prisma.serverSettings.findUnique({
    where: { id: 1 },
    select: brandingFields,
  });
  res.json(branding ?? { displayName: null, logo: null });
});

router.put("/", authenticate, requireAdmin, async (req, res) => {
  const { displayName, logo } = (req.body ?? {}) as Partial<
    Record<keyof ServerBranding, unknown>
  >;
  if (
    displayName !== null &&
    (typeof displayName !== "string" ||
      displayName.trim().length > BRANDING_NAME_MAX_LENGTH)
  ) {
    res
      .status(400)
      .json({ error: "Enter a display name of up to 48 characters" });
    return;
  }
  if (logo !== null && (typeof logo !== "string" || !isSupportedLogo(logo))) {
    res
      .status(400)
      .json({ error: "Use a PNG, JPEG or WebP logo up to 64 KiB" });
    return;
  }
  const name = displayName?.trim() ?? null;
  const branding: ServerBranding = {
    displayName: name === "" ? null : name,
    logo,
  };
  res.json(
    await prisma.serverSettings.upsert({
      where: { id: 1 },
      create: { id: 1, ...branding },
      update: branding,
      select: brandingFields,
    })
  );
});

export default router;
