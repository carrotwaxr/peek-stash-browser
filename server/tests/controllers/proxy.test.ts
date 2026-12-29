import type { StashInstance } from "@prisma/client";
import { type Mock, beforeEach, describe, expect, it, vi } from "vitest";
// =============================================================================
// Imports (after mocks)
// =============================================================================

import {
  proxyClipPreview,
  proxyImage,
  proxyScenePoster,
  proxyScenePreview,
  proxySceneWebp,
  proxyStashMedia,
} from "../../controllers/proxy.js";
import {
  ServiceUnavailableError,
  errorHandler,
} from "../../middleware/errorHandler.js";
import prisma from "../../prisma/singleton.js";
import {
  canUserAccessEntity,
  canUserSeeApartFromOwnHides,
} from "../../services/EntityAccessService.js";
import { stashInstanceManager } from "../../services/StashInstanceManager.js";
import { mediaProxyLimiter } from "../../utils/proxyLimiter.js";
import { malformed, reqFor, resFor } from "../helpers/controllerTestUtils.js";
import { stashInstanceRow } from "../helpers/fixtures.js";
import { must } from "../helpers/must.js";
import { partialRow } from "../helpers/prismaMock.js";

// =============================================================================
// Mocks (must be before imports)
// =============================================================================

vi.mock(
  "../../prisma/singleton.js",
  () => import("../helpers/prismaSingletonMock.js")
);

vi.mock("../../services/EntityAccessService.js", () => ({
  canUserAccessEntity: vi.fn().mockResolvedValue(true),
  canUserSeeApartFromOwnHides: vi.fn().mockResolvedValue(true),
}));

vi.mock("../../utils/logger.js", () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

/** The parts of the upstream response the proxy reads. */
interface FakeProxyRes {
  headers: Record<string, string>;
  statusCode: number;
  resume?: Mock<() => void>;
}

/** The parts of the upstream request the proxy calls. */
interface FakeProxyReq {
  destroyed: boolean;
  destroy: Mock<() => void>;
  on: Mock<(event: string, cb: (error: Error) => void) => void>;
  setTimeout: Mock<(ms: number, cb: () => void) => void>;
}

/** `http.get` and `https.get` as the proxy calls them. */
type FakeGet = (
  url: string,
  options: object,
  callback: (res: FakeProxyRes) => void
) => FakeProxyReq;

/** `stream.pipeline(source, destination, callback)` as the proxy calls it. */
type FakePipeline = (
  source: unknown,
  destination: unknown,
  callback: (error: Error | null) => void
) => unknown;

const { mockHttpGet, mockHttpsGet, mockPipeline } = vi.hoisted(() => ({
  mockHttpGet: vi.fn<FakeGet>(),
  mockHttpsGet: vi.fn<FakeGet>(),
  // The transfer completes at once, which frees the concurrency slot; the
  // real streaming (and Stash failing mid-body) is proxy.http.test.ts's
  mockPipeline: vi.fn<FakePipeline>((_source, destination, callback) => {
    callback(null);
    return destination;
  }),
}));

// Mock http and https modules to intercept proxyHttpRequest
vi.mock("http", () => ({
  default: {
    get: mockHttpGet,
    Agent: vi.fn(function () {
      return { keepAlive: true };
    }),
  },
  Agent: vi.fn(function () {
    return { keepAlive: true };
  }),
}));
vi.mock("https", () => ({
  default: {
    get: mockHttpsGet,
    Agent: vi.fn(function () {
      return { keepAlive: true };
    }),
  },
  Agent: vi.fn(function () {
    return { keepAlive: true };
  }),
}));
// Only proxy.ts imports "stream" in this file's module graph
vi.mock("stream", () => ({ pipeline: mockPipeline }));

const mockPrisma = vi.mocked(prisma, true);
const mockCanUserAccessEntity = vi.mocked(canUserAccessEntity);
const mockSeeApartFromOwnHides = vi.mocked(canUserSeeApartFromOwnHides);

// =============================================================================
// Helpers
// =============================================================================

const USER = { id: 7, username: "u", role: "USER" };

/**
 * Sets up http.get to simulate a successful proxied response. The mocked
 * `pipeline` completes the transfer at once, so the concurrency slot is
 * released, preventing timeouts from slot exhaustion.
 * Returns the mock proxyReq object for assertions.
 */
function setupHttpGetSuccess(headers: Record<string, string> = {}) {
  const mockProxyRes: FakeProxyRes = {
    headers: {
      "content-type": "video/mp4",
      "content-length": "12345",
      ...headers,
    },
    statusCode: 200,
  };

  const mockProxyReq: FakeProxyReq = {
    destroyed: false,
    destroy: vi.fn(),
    on: vi.fn(),
    setTimeout: vi.fn(),
  };

  mockHttpGet.mockImplementation((_url, _opts, callback) => {
    callback(mockProxyRes);
    return mockProxyReq;
  });

  // Also set up https.get for https:// URLs
  mockHttpsGet.mockImplementation((_url, _opts, callback) => {
    callback(mockProxyRes);
    return mockProxyReq;
  });

  return { mockProxyReq, mockProxyRes };
}

/**
 * Load `rows` into the real instance manager, as its database query returns
 * them (enabled instances, in priority order).
 */
async function loadInstances(...rows: StashInstance[]): Promise<void> {
  mockPrisma.stashInstance.findMany.mockResolvedValue(rows);
  await stashInstanceManager.reload();
}

/** Three enabled instances on one Stash address; inst-default comes first. */
async function restoreDefaults() {
  await loadInstances(
    ...["inst-default", "inst-a", "inst-b"].map((id, priority) =>
      stashInstanceRow({
        id,
        priority,
        url: "http://stash:9999/graphql",
        apiKey: "test-api-key",
      })
    )
  );
  mockCanUserAccessEntity.mockResolvedValue(true);
  mockSeeApartFromOwnHides.mockResolvedValue(true);
}

/**
 * The owner's instance id is literally "default". Here another instance has
 * the top priority, so "the default instance" and the instance named
 * "default" differ.
 */
const TOP_PRIORITY = stashInstanceRow({
  id: "b",
  priority: 0,
  url: "http://stash-b:9999/graphql",
  apiKey: "key-b",
});
const NAMED_DEFAULT = stashInstanceRow({
  id: "default",
  priority: 5,
  url: "http://stash-default:9999/graphql",
  apiKey: "key-default",
});

// =============================================================================
// Tests
// =============================================================================

describe("Proxy Controller", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    // Restore default mock return values after clearAllMocks
    await restoreDefaults();
  });

  // ===========================================================================
  // Every media request names its instance
  // ===========================================================================

  describe("the instance a media request names", () => {
    /** Runs each by-id route with `query`, returning each response. */
    async function runByIdRoutes(query: Record<string, unknown>) {
      const q = malformed(query);
      const responses = {
        preview: resFor(proxyScenePreview),
        webp: resFor(proxySceneWebp),
        clip: resFor(proxyClipPreview),
        image: resFor(proxyImage),
      };
      await proxyScenePreview(
        reqFor(proxyScenePreview, {
          params: { id: "1" },
          query: q,
          user: USER,
        }),
        responses.preview
      );
      await proxySceneWebp(
        reqFor(proxySceneWebp, { params: { id: "1" }, query: q, user: USER }),
        responses.webp
      );
      await proxyClipPreview(
        reqFor(proxyClipPreview, {
          params: { id: "9" },
          query: q,
          user: USER,
        }),
        responses.clip
      );
      await proxyImage(
        reqFor(proxyImage, {
          params: { imageId: "3", type: "thumbnail" },
          query: q,
          user: USER,
        }),
        responses.image
      );
      return Object.values(responses);
    }

    function expectNothingRead(): void {
      for (const model of [
        mockPrisma.stashScene,
        mockPrisma.stashClip,
        mockPrisma.stashImage,
      ]) {
        expect(model.findUnique).not.toHaveBeenCalled();
      }
      expect(mockCanUserAccessEntity).not.toHaveBeenCalled();
      expect(mockHttpGet).not.toHaveBeenCalled();
    }

    it("each by-id media route answers 400 without instanceId and fetches nothing", async () => {
      setupHttpGetSuccess();

      for (const res of await runByIdRoutes({})) {
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
          error: "instanceId is required",
        });
      }
      expectNothingRead();
    });

    it("a repeated instanceId answers 400, not 500", async () => {
      setupHttpGetSuccess();
      const query = { instanceId: ["inst-a", "inst-b"] };

      const media = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, {
          query: malformed({ path: "/performer/5/image", ...query }),
          user: USER,
        }),
        media
      );

      for (const res of [media, ...(await runByIdRoutes(query))]) {
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
          error: "instanceId is required",
        });
      }
      expectNothingRead();
    });

    it("with instanceId, the route serves that instance's row when two instances share the id", async () => {
      await loadInstances(TOP_PRIORITY, NAMED_DEFAULT);
      setupHttpGetSuccess();
      // Both instances hold scene 1, clip 9 and image 3; only `default`'s
      // row may be read, checked and fetched
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({ stashInstanceId: "default", deletedAt: null })
      );
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: "http://stash-default:9999/scene/1/scene_marker/9/stream",
          screenshotPath: null,
          stashInstanceId: "default",
          deletedAt: null,
        })
      );
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "/image/3/thumbnail",
          pathPreview: null,
          pathImage: null,
          stashInstanceId: "default",
          deletedAt: null,
        })
      );

      await runByIdRoutes({ instanceId: "default" });

      const key = (id: string) => ({
        id_stashInstanceId: { id, stashInstanceId: "default" },
      });
      // The scene routes need no row beyond the access check's
      expect(mockPrisma.stashScene.findUnique).not.toHaveBeenCalled();
      expect(
        must(mockPrisma.stashClip.findUnique.mock.calls[0])[0].where
      ).toEqual(key("9"));
      expect(
        must(mockPrisma.stashImage.findUnique.mock.calls[0])[0].where
      ).toEqual(key("3"));
      expect(
        mockCanUserAccessEntity.mock.calls.map(([, type, id, instanceId]) => [
          type,
          id,
          instanceId,
        ])
      ).toEqual([
        ["scene", "1", "default"],
        ["scene", "1", "default"],
        ["clip", "9", "default"],
        ["image", "3", "default"],
      ]);
      expect(mockHttpGet.mock.calls.map(([url]) => url)).toEqual([
        "http://stash-default:9999/scene/1/preview?apikey=key-default",
        "http://stash-default:9999/scene/1/webp?apikey=key-default",
        "http://stash-default:9999/scene/1/scene_marker/9/stream?apikey=key-default",
        "http://stash-default:9999/image/3/thumbnail?apikey=key-default",
      ]);
    });

    it("a row soft-deleted on the named instance after the access check is not found", async () => {
      setupHttpGetSuccess();
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "/image/1/thumbnail",
          stashInstanceId: "inst-a",
          deletedAt: new Date(),
        })
      );

      const res = resFor(proxyImage);
      await proxyImage(
        reqFor(proxyImage, {
          params: { imageId: "1", type: "thumbnail" },
          query: { instanceId: "inst-a" },
          user: USER,
        }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("proxyStashMedia answers 400 without instanceId", async () => {
      setupHttpGetSuccess();
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(
        reqFor(proxyStashMedia, {
          query: { path: "/performer/5/image" },
          user: USER,
        }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "instanceId is required",
      });
      expect(mockSeeApartFromOwnHides).not.toHaveBeenCalled();
      expect(mockHttpGet).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // proxyStashMedia
  // ===========================================================================

  describe("proxyStashMedia", () => {
    it("returns 400 when path is missing", async () => {
      const req = reqFor(proxyStashMedia, { query: {}, user: USER });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Missing or invalid path parameter",
      });
    });

    it("returns 400 when path does not start with /", async () => {
      const req = reqFor(proxyStashMedia, {
        query: { path: "scene/123/preview" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid path parameter",
      });
    });

    it("returns 400 when path contains .. (traversal attack)", async () => {
      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/../../etc/passwd" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid path parameter",
      });
    });

    it("returns 400 when path contains :// (protocol injection)", async () => {
      const req = reqFor(proxyStashMedia, {
        query: { path: "/redirect?url=http://evil.com" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid path parameter",
      });
    });

    it("returns 400 for /graphql?query=... and never calls http.get", async () => {
      setupHttpGetSuccess();
      const req = reqFor(proxyStashMedia, {
        query: { path: "/graphql?query={version{version}}" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid path parameter",
      });
      expect(mockHttpGet).not.toHaveBeenCalled();
      expect(mockSeeApartFromOwnHides).not.toHaveBeenCalled();
    });

    it("returns 400 for a hash-keyed sprite path", async () => {
      setupHttpGetSuccess();
      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/54d60970d229e3a3_sprite.jpg" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 400 for a malformed instanceId", async () => {
      setupHttpGetSuccess();
      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/1/screenshot", instanceId: "inst a" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 404 when the user could not see the entity in the path apart from their own hides", async () => {
      setupHttpGetSuccess();
      mockSeeApartFromOwnHides.mockResolvedValue(false);

      const req = reqFor(proxyStashMedia, {
        query: { path: "/performer/5/image", instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(mockSeeApartFromOwnHides).toHaveBeenCalledWith(
        7,
        "performer",
        "5",
        "inst-a"
      );
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("checks both the scene and the clip for a scene_marker path", async () => {
      setupHttpGetSuccess();

      const req = reqFor(proxyStashMedia, {
        query: {
          path: "/scene/2587/scene_marker/429/screenshot",
          instanceId: "inst-a",
        },
        user: USER,
      });
      await proxyStashMedia(req, resFor(proxyStashMedia));

      expect(mockSeeApartFromOwnHides).toHaveBeenCalledWith(
        7,
        "scene",
        "2587",
        "inst-a"
      );
      expect(mockSeeApartFromOwnHides).toHaveBeenCalledWith(
        7,
        "clip",
        "429",
        "inst-a"
      );
      expect(mockHttpGet).toHaveBeenCalledTimes(1);

      // Either entity hidden hides the clip media
      for (const hidden of ["scene", "clip"]) {
        mockHttpGet.mockClear();
        mockSeeApartFromOwnHides.mockImplementation((_u, entityType) =>
          Promise.resolve(entityType !== hidden)
        );
        const res = resFor(proxyStashMedia);
        await proxyStashMedia(req, res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(mockHttpGet).not.toHaveBeenCalled();
      }
    });

    it("returns 404 for an instance that is not enabled (disabled or deleted)", async () => {
      setupHttpGetSuccess();
      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/1/preview", instanceId: "bad-id" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("with instanceId=default fetches from the `default` instance when another has higher priority", async () => {
      await loadInstances(TOP_PRIORITY, NAMED_DEFAULT);
      setupHttpGetSuccess();

      const req = reqFor(proxyStashMedia, {
        query: { path: "/performer/5/image", instanceId: "default" },
        user: USER,
      });
      await proxyStashMedia(req, resFor(proxyStashMedia));

      expect(mockSeeApartFromOwnHides).toHaveBeenCalledWith(
        7,
        "performer",
        "5",
        "default"
      );
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash-default:9999/performer/5/image?apikey=key-default",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("constructs correct URL and calls proxyHttpRequest for valid path", async () => {
      const { mockProxyRes } = setupHttpGetSuccess();

      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/12/vtt/sprite", instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/12/vtt/sprite?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
      // Stash's response goes to the client as it is, with Stash's status
      expect(mockPipeline).toHaveBeenCalledWith(
        mockProxyRes,
        res,
        expect.any(Function)
      );
      expect(res.status.mock.calls).toEqual([[200]]);
    });

    it("appends apikey with & when path already contains query params", async () => {
      setupHttpGetSuccess();

      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/1/screenshot?t=5", instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/1/screenshot?t=5&apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("forwards only t and default upstream", async () => {
      setupHttpGetSuccess();

      const req = reqFor(proxyStashMedia, {
        query: {
          path: "/performer/6/image?t=5&apikey=evil&x=1&default=true&redirect=http://evil.test",
          instanceId: "inst-a",
        },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/performer/6/image?t=5&default=true&apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("sets private Cache-Control even when Stash sends public", async () => {
      setupHttpGetSuccess({ "cache-control": "public, max-age=604800" });

      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/1/screenshot", instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, max-age=604800"
      );
    });

    it("forwards nothing and holds no slot once the client has gone", async () => {
      setupHttpGetSuccess();

      // Seven requests whose browser moved on while they waited on the
      // session and access checks: more than the six upstream slots. Each
      // must be dropped without an upstream request, or the slot it takes
      // starves every later request.
      for (let i = 0; i < 7; i++) {
        const res = resFor(proxyStashMedia);
        res.destroyed = true;
        await proxyStashMedia(
          reqFor(proxyStashMedia, {
            query: { path: `/scene/${i + 1}/screenshot`, instanceId: "inst-a" },
            user: USER,
          }),
          res
        );
      }
      expect(mockHttpGet).not.toHaveBeenCalled();

      // A live request still gets a slot afterwards (hangs here if leaked)
      const live = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, {
          query: { path: "/scene/9/screenshot", instanceId: "inst-a" },
          user: USER,
        }),
        live
      );
      expect(mockHttpGet).toHaveBeenCalledTimes(1);
      expect(live.status).toHaveBeenCalledWith(200);
    });

    it("uses a private, immutable default when Stash sends no Cache-Control", async () => {
      setupHttpGetSuccess();

      const req = reqFor(proxyStashMedia, {
        query: { path: "/scene/1/screenshot", instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyStashMedia);

      await proxyStashMedia(req, res);

      expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, max-age=31536000, immutable"
      );
    });
  });

  // ===========================================================================
  // proxyScenePreview
  // ===========================================================================

  describe("proxyScenePreview", () => {
    it("returns 400 when id is missing", async () => {
      const req = reqFor(proxyScenePreview, {
        params: malformed({}),
        user: USER,
      });
      const res = resFor(proxyScenePreview);

      await proxyScenePreview(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "Missing scene ID" });
    });

    it("returns 400 for a non-numeric id", async () => {
      const req = reqFor(proxyScenePreview, {
        params: { id: "scene-1" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePreview);

      await proxyScenePreview(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockPrisma.stashScene.findUnique).not.toHaveBeenCalled();
    });

    it("returns 404 Not found for a scene the access check finds no live row for", async () => {
      // The check reads the row: missing and soft-deleted scenes fail it
      mockCanUserAccessEntity.mockResolvedValue(false);
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePreview, {
        params: { id: "999" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePreview);

      await proxyScenePreview(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockPrisma.stashScene.findUnique).not.toHaveBeenCalled();
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("checks the scene by (id, instanceId)", async () => {
      mockCanUserAccessEntity.mockResolvedValue(false);

      const req = reqFor(proxyScenePreview, {
        params: { id: "1" },
        query: { instanceId: "inst-b" },
        user: USER,
      });
      await proxyScenePreview(req, resFor(proxyScenePreview));

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "scene",
        "1",
        "inst-b"
      );
    });

    it("returns 404 when canUserAccessEntity is false", async () => {
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({
          stashInstanceId: "inst-a",
        })
      );
      mockCanUserAccessEntity.mockResolvedValue(false);
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePreview, {
        params: { id: "42" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePreview);

      await proxyScenePreview(req, res);

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "scene",
        "42",
        "inst-a"
      );
      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 404 when the row's instance is not enabled (disabled or deleted)", async () => {
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({
          stashInstanceId: "bad-instance",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePreview, {
        params: { id: "1" },
        query: { instanceId: "bad-instance" },
        user: USER,
      });
      const res = resFor(proxyScenePreview);

      await proxyScenePreview(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("with instanceId=default checks and fetches the scene on `default`", async () => {
      await loadInstances(TOP_PRIORITY, NAMED_DEFAULT);
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({ stashInstanceId: "default" })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePreview, {
        params: { id: "42" },
        query: { instanceId: "default" },
        user: USER,
      });
      await proxyScenePreview(req, resFor(proxyScenePreview));

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "scene",
        "42",
        "default"
      );
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash-default:9999/scene/42/preview?apikey=key-default",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("constructs correct Stash URL with preview path", async () => {
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePreview, {
        params: { id: "42" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePreview);

      await proxyScenePreview(req, res);

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/42/preview?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });
  });

  // ===========================================================================
  // proxyScenePoster
  // ===========================================================================

  describe("proxyScenePoster", () => {
    it("answers the scene's screenshot with a session, private", async () => {
      setupHttpGetSuccess({ "cache-control": "public, max-age=3600" });

      const req = reqFor(proxyScenePoster, {
        params: { sceneId: "42" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePoster);

      await proxyScenePoster(req, res);

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "scene",
        "42",
        "inst-a"
      );
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/42/screenshot?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
      expect(res.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "private, max-age=3600"
      );
    });

    it("is served from the instance the request names", async () => {
      await loadInstances(TOP_PRIORITY, NAMED_DEFAULT);
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePoster, {
        params: { sceneId: "42" },
        query: { instanceId: "default" },
        user: USER,
      });
      await proxyScenePoster(req, resFor(proxyScenePoster));

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash-default:9999/scene/42/screenshot?apikey=key-default",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("returns 404 for a scene the user may not see, with no fetch", async () => {
      mockCanUserAccessEntity.mockResolvedValue(false);
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePoster, {
        params: { sceneId: "42" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePoster);

      await proxyScenePoster(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 400 without instanceId, before any check", async () => {
      setupHttpGetSuccess();

      const req = reqFor(proxyScenePoster, {
        params: { sceneId: "42" },
        user: USER,
      });
      const res = resFor(proxyScenePoster);

      await proxyScenePoster(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockCanUserAccessEntity).not.toHaveBeenCalled();
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 400 for a non-numeric scene id", async () => {
      const req = reqFor(proxyScenePoster, {
        params: { sceneId: "scene-1" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyScenePoster);

      await proxyScenePoster(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockCanUserAccessEntity).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // proxySceneWebp
  // ===========================================================================

  describe("proxySceneWebp", () => {
    it("returns 400 when id is missing", async () => {
      const req = reqFor(proxySceneWebp, { params: malformed({}), user: USER });
      const res = resFor(proxySceneWebp);

      await proxySceneWebp(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "Missing scene ID" });
    });

    it("returns 400 for a non-numeric id", async () => {
      const req = reqFor(proxySceneWebp, {
        params: { id: "scene-7" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxySceneWebp);

      await proxySceneWebp(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockPrisma.stashScene.findUnique).not.toHaveBeenCalled();
    });

    it("returns 404 Not found for a scene the access check finds no live row for", async () => {
      // The check reads the row: missing and soft-deleted scenes fail it
      mockCanUserAccessEntity.mockResolvedValue(false);
      setupHttpGetSuccess();

      const req = reqFor(proxySceneWebp, {
        params: { id: "999" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxySceneWebp);

      await proxySceneWebp(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockPrisma.stashScene.findUnique).not.toHaveBeenCalled();
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("checks the scene by (id, instanceId)", async () => {
      mockCanUserAccessEntity.mockResolvedValue(false);

      const req = reqFor(proxySceneWebp, {
        params: { id: "7" },
        query: { instanceId: "inst-b" },
        user: USER,
      });
      await proxySceneWebp(req, resFor(proxySceneWebp));

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "scene",
        "7",
        "inst-b"
      );
    });

    it("returns 404 when canUserAccessEntity is false", async () => {
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({
          stashInstanceId: "inst-a",
        })
      );
      mockCanUserAccessEntity.mockResolvedValue(false);
      setupHttpGetSuccess();

      const req = reqFor(proxySceneWebp, {
        params: { id: "7" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxySceneWebp);

      await proxySceneWebp(req, res);

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "scene",
        "7",
        "inst-a"
      );
      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("constructs correct Stash URL with webp path", async () => {
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxySceneWebp, {
        params: { id: "7" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxySceneWebp);

      await proxySceneWebp(req, res);

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/7/webp?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });
  });

  // ===========================================================================
  // proxyClipPreview
  // ===========================================================================

  describe("proxyClipPreview", () => {
    it("returns 400 when id is missing", async () => {
      const req = reqFor(proxyClipPreview, {
        params: malformed({}),
        user: USER,
      });
      const res = resFor(proxyClipPreview);

      await proxyClipPreview(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "Missing clip ID" });
    });

    it("returns 404 Not found when the clip's row is gone after the access check", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(null);

      const req = reqFor(proxyClipPreview, {
        params: { id: "99" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyClipPreview);

      await proxyClipPreview(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
    });

    it("ignores soft-deleted clips", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: "http://stash:9999/scene/1/scene_marker/429/stream",
          screenshotPath: null,
          deletedAt: new Date(),
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyClipPreview, {
        params: { id: "429" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyClipPreview);
      await proxyClipPreview(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("looks the row up by (id, instanceId)", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(null);

      const req = reqFor(proxyClipPreview, {
        params: { id: "429" },
        query: { instanceId: "inst-b" },
        user: USER,
      });
      await proxyClipPreview(req, resFor(proxyClipPreview));

      expect(mockPrisma.stashClip.findUnique).toHaveBeenCalledWith({
        where: { id_stashInstanceId: { id: "429", stashInstanceId: "inst-b" } },
        select: {
          streamPath: true,
          screenshotPath: true,
          deletedAt: true,
        },
      });
    });

    it("checks the clip with canUserAccessEntity(userId, 'clip', id, instanceId)", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: "http://stash:9999/scene/1/scene_marker/429/stream",
          screenshotPath: null,
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyClipPreview, {
        params: { id: "429" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      await proxyClipPreview(req, resFor(proxyClipPreview));

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "clip",
        "429",
        "inst-a"
      );
      expect(mockHttpGet).toHaveBeenCalledTimes(1);

      mockHttpGet.mockClear();
      mockCanUserAccessEntity.mockResolvedValue(false);
      const res = resFor(proxyClipPreview);
      await proxyClipPreview(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 404 when clip has no media path (both streamPath and screenshotPath null)", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: null,
          screenshotPath: null,
          stashInstanceId: "inst-a",
        })
      );

      const req = reqFor(proxyClipPreview, {
        params: { id: "1" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyClipPreview);

      await proxyClipPreview(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        error: "Clip preview not found",
      });
    });

    it("uses streamPath when available", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: "http://stash:9999/scene/1/stream?start=10&end=30",
          screenshotPath: "http://stash:9999/scene/1/screenshot?t=10",
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyClipPreview, {
        params: { id: "1" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyClipPreview);

      await proxyClipPreview(req, res);

      // streamPath already has ?, so apikey appended with &
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/1/stream?start=10&end=30&apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("a clip with # in its stream path answers 404 and fetches nothing", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: "http://stash:9999/scene/1/scene_marker/429/stream#x",
          screenshotPath: null,
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const res = resFor(proxyClipPreview);
      await proxyClipPreview(
        reqFor(proxyClipPreview, {
          params: { id: "429" },
          query: { instanceId: "inst-a" },
          user: USER,
        }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
      expect(mockHttpsGet).not.toHaveBeenCalled();
    });

    it("falls back to screenshotPath when streamPath is null", async () => {
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        partialRow({
          streamPath: null,
          screenshotPath: "http://stash:9999/scene/1/screenshot",
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyClipPreview, {
        params: { id: "2" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyClipPreview);

      await proxyClipPreview(req, res);

      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/scene/1/screenshot?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });
  });

  // ===========================================================================
  // proxyImage
  // ===========================================================================

  describe("proxyImage", () => {
    it("returns 400 when imageId is missing", async () => {
      const req = reqFor(proxyImage, {
        params: malformed({ type: "thumbnail" }),
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({ error: "Missing image ID" });
    });

    it("returns 400 for a non-numeric id", async () => {
      const req = reqFor(proxyImage, {
        params: { imageId: "img-1", type: "thumbnail" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockPrisma.stashImage.findUnique).not.toHaveBeenCalled();
    });

    it("returns 400 when type is invalid", async () => {
      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "poster" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid image type. Must be: thumbnail, preview, or image",
      });
    });

    it("returns 400 when type is missing", async () => {
      const req = reqFor(proxyImage, {
        params: malformed({ imageId: "1" }),
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "Invalid image type. Must be: thumbnail, preview, or image",
      });
    });

    it("returns 404 Not found when the image's row is gone after the access check", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(null);

      const req = reqFor(proxyImage, {
        params: { imageId: "999", type: "thumbnail" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
    });

    it("looks the row up by (id, instanceId)", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(null);

      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "thumbnail" },
        query: { instanceId: "inst-b" },
        user: USER,
      });
      await proxyImage(req, resFor(proxyImage));

      expect(mockPrisma.stashImage.findUnique).toHaveBeenCalledWith({
        where: { id_stashInstanceId: { id: "1", stashInstanceId: "inst-b" } },
        select: {
          pathThumbnail: true,
          pathPreview: true,
          pathImage: true,
          deletedAt: true,
        },
      });
    });

    it("returns 404 when canUserAccessEntity is false", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "/image/1/thumbnail",
          pathPreview: null,
          pathImage: null,
          stashInstanceId: "inst-a",
        })
      );
      mockCanUserAccessEntity.mockResolvedValue(false);
      setupHttpGetSuccess();

      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "thumbnail" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(mockCanUserAccessEntity).toHaveBeenCalledWith(
        7,
        "image",
        "1",
        "inst-a"
      );
      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("returns 404 when image path for type is null", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: null,
          pathPreview: "/some/path",
          pathImage: "/some/path",
          stashInstanceId: "inst-a",
        })
      );

      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "thumbnail" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({
        error: "Image thumbnail path not available",
      });
    });

    it("an image whose stored path names another host is fetched from the instance's base URL", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "http://old-host:9999/image/1/thumbnail?t=3",
          pathPreview: null,
          pathImage: null,
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      await proxyImage(
        reqFor(proxyImage, {
          params: { imageId: "1", type: "thumbnail" },
          query: { instanceId: "inst-a" },
          user: USER,
        }),
        resFor(proxyImage)
      );

      expect(mockHttpGet).toHaveBeenCalledTimes(1);
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/image/1/thumbnail?t=3&apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("an image path holding # answers 404 and fetches nothing", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "/image/1/thumbnail#x",
          pathPreview: null,
          pathImage: null,
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const res = resFor(proxyImage);
      await proxyImage(
        reqFor(proxyImage, {
          params: { imageId: "1", type: "thumbnail" },
          query: { instanceId: "inst-a" },
          user: USER,
        }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(404);
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("handles full URL paths (starting with http)", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "http://stash:9999/image/1/thumbnail",
          pathPreview: null,
          pathImage: null,
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "thumbnail" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      // Full URL: apikey appended directly (no stashUrl prefix)
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/image/1/thumbnail?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("handles relative paths (prepends stashUrl)", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: null,
          pathPreview: "/image/2/preview",
          pathImage: null,
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyImage, {
        params: { imageId: "2", type: "preview" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      // Relative path: stashUrl prepended
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/image/2/preview?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("rebases a full https URL path onto the instance's address", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: null,
          pathPreview: null,
          pathImage: "https://stash-cdn.example.com/image/3/full",
          stashInstanceId: "inst-a",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyImage, {
        params: { imageId: "3", type: "image" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      // The stored host is not used: the key goes to the instance's address
      expect(mockHttpsGet).not.toHaveBeenCalled();
      expect(mockHttpGet).toHaveBeenCalledWith(
        "http://stash:9999/image/3/full?apikey=test-api-key",
        expect.any(Object),
        expect.any(Function)
      );
    });

    it("returns 404 for a soft-deleted image", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({ pathThumbnail: "/thumb", deletedAt: new Date() })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "thumbnail" },
        query: { instanceId: "inst-a" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });

    it("maps each valid type to the correct path field", async () => {
      const pathData = {
        pathThumbnail: "/thumb/path",
        pathPreview: "/preview/path",
        pathImage: "/image/path",
        stashInstanceId: "inst-a",
      };

      const typeMappings = [
        { type: "thumbnail", expectedPath: "/thumb/path" },
        { type: "preview", expectedPath: "/preview/path" },
        { type: "image", expectedPath: "/image/path" },
      ];

      for (const { type, expectedPath } of typeMappings) {
        vi.clearAllMocks();
        await restoreDefaults();
        mockPrisma.stashImage.findUnique.mockResolvedValue(
          partialRow(pathData)
        );
        setupHttpGetSuccess();

        const req = reqFor(proxyImage, {
          params: { imageId: "1", type },
          query: { instanceId: "inst-a" },
          user: USER,
        });
        const res = resFor(proxyImage);

        await proxyImage(req, res);

        expect(mockHttpGet).toHaveBeenCalledWith(
          `http://stash:9999${expectedPath}?apikey=test-api-key`,
          expect.any(Object),
          expect.any(Function)
        );
      }
    });

    it("returns 404 when the row's instance is not enabled (disabled or deleted)", async () => {
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        partialRow({
          pathThumbnail: "/thumb",
          pathPreview: null,
          pathImage: null,
          stashInstanceId: "bad-instance",
        })
      );
      setupHttpGetSuccess();

      const req = reqFor(proxyImage, {
        params: { imageId: "1", type: "thumbnail" },
        query: { instanceId: "bad-instance" },
        user: USER,
      });
      const res = resFor(proxyImage);

      await proxyImage(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: "Not found" });
      expect(mockHttpGet).not.toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // An instance whose id is "default" (the owner's)
  // ===========================================================================

  describe("an instance whose id is `default`", () => {
    it("the owner's setup, `default` alone at priority 0, serves it when named and refuses a request that names none", async () => {
      await loadInstances({ ...NAMED_DEFAULT, priority: 0 });
      setupHttpGetSuccess();
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        partialRow({ stashInstanceId: "default" })
      );

      const responses = [];
      for (const query of [{ instanceId: "default" }, {}]) {
        const media = resFor(proxyStashMedia);
        await proxyStashMedia(
          reqFor(proxyStashMedia, {
            query: { path: "/performer/5/image", ...query },
            user: USER,
          }),
          media
        );
        const preview = resFor(proxyScenePreview);
        await proxyScenePreview(
          reqFor(proxyScenePreview, {
            params: { id: "42" },
            query,
            user: USER,
          }),
          preview
        );
        responses.push(media, preview);
      }

      expect(mockHttpGet.mock.calls.map(([url]) => url)).toEqual([
        "http://stash-default:9999/performer/5/image?apikey=key-default",
        "http://stash-default:9999/scene/42/preview?apikey=key-default",
      ]);
      expect(
        [
          ...mockSeeApartFromOwnHides.mock.calls,
          ...mockCanUserAccessEntity.mock.calls,
        ].map(([, , , instanceId]) => instanceId)
      ).toEqual(["default", "default"]);
      expect(responses.map((res) => res.status.mock.calls)).toEqual([
        [[200]],
        [[200]],
        [[400]],
        [[400]],
      ]);
    });
  });

  // ===========================================================================
  // Missing and refused alike
  // ===========================================================================

  describe("a by-id route answers a missing row and a refused one alike", () => {
    /** Each by-id route, run once with the mocks as they stand. */
    const ROUTES = {
      preview: async () => {
        const res = resFor(proxyScenePreview);
        await proxyScenePreview(
          reqFor(proxyScenePreview, {
            params: { id: "42" },
            query: { instanceId: "inst-a" },
            user: USER,
          }),
          res
        );
        return res;
      },
      webp: async () => {
        const res = resFor(proxySceneWebp);
        await proxySceneWebp(
          reqFor(proxySceneWebp, {
            params: { id: "42" },
            query: { instanceId: "inst-a" },
            user: USER,
          }),
          res
        );
        return res;
      },
      clip: async () => {
        const res = resFor(proxyClipPreview);
        await proxyClipPreview(
          reqFor(proxyClipPreview, {
            params: { id: "42" },
            query: { instanceId: "inst-a" },
            user: USER,
          }),
          res
        );
        return res;
      },
      image: async () => {
        const res = resFor(proxyImage);
        await proxyImage(
          reqFor(proxyImage, {
            params: { imageId: "42", type: "thumbnail" },
            query: { instanceId: "inst-a" },
            user: USER,
          }),
          res
        );
        return res;
      },
    };

    /** The row each route reads, present or not. */
    function rows(present: boolean): void {
      mockPrisma.stashScene.findUnique.mockResolvedValue(
        present ? partialRow({ deletedAt: null }) : null
      );
      mockPrisma.stashClip.findUnique.mockResolvedValue(
        present
          ? partialRow({
              streamPath: "http://stash:9999/scene/1/scene_marker/42/stream",
              screenshotPath: null,
              deletedAt: null,
            })
          : null
      );
      mockPrisma.stashImage.findUnique.mockResolvedValue(
        present
          ? partialRow({
              pathThumbnail: "/image/42/thumbnail",
              pathPreview: null,
              pathImage: null,
              deletedAt: null,
            })
          : null
      );
    }

    /** What a caller can observe: the answer and the reads it cost. */
    function observed(res: {
      status: { mock: { calls: unknown[][] } };
      json: { mock: { calls: unknown[][] } };
    }) {
      return {
        status: res.status.mock.calls,
        body: res.json.mock.calls,
        reads: [
          mockPrisma.stashScene.findUnique.mock.calls.length,
          mockPrisma.stashClip.findUnique.mock.calls.length,
          mockPrisma.stashImage.findUnique.mock.calls.length,
          mockCanUserAccessEntity.mock.calls.length,
        ],
      };
    }

    for (const [name, run] of Object.entries(ROUTES)) {
      it(`${name}: a missing row and a refused one get the same answer after the same reads`, async () => {
        setupHttpGetSuccess();
        // The access check finds no row for a missing entity
        mockCanUserAccessEntity.mockResolvedValue(false);

        rows(false);
        const missing = observed(await run());

        vi.clearAllMocks();
        mockCanUserAccessEntity.mockResolvedValue(false);
        rows(true);
        const refused = observed(await run());

        expect(missing.status).toEqual([[404]]);
        expect(missing.body).toEqual([[{ error: "Not found" }]]);
        expect(refused).toEqual(missing);
        expect(mockHttpGet).not.toHaveBeenCalled();
      });
    }
  });

  // ===========================================================================
  // SECURITY tests
  // ===========================================================================

  describe("Security", () => {
    it("rejects path traversal with .. in proxyStashMedia", async () => {
      const traversalPaths = [
        "/../../etc/passwd",
        "/scene/../../../secrets",
        "/a/b/c/../../..",
        "/scene/1/../../graphql",
        "/performer/1/image/../../graphql",
      ];

      for (const path of traversalPaths) {
        const req = reqFor(proxyStashMedia, { query: { path }, user: USER });
        const res = resFor(proxyStashMedia);

        await proxyStashMedia(req, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
          error: "Invalid path parameter",
        });
      }
    });

    it("rejects protocol injection with :// in proxyStashMedia", async () => {
      const injectionPaths = [
        "/redirect?target=http://evil.com",
        "/scene/1?redirect=https://attacker.org",
        "/ftp://internal-server/data",
        "//evil.test/scene/1/screenshot",
      ];

      for (const path of injectionPaths) {
        const req = reqFor(proxyStashMedia, { query: { path }, user: USER });
        const res = resFor(proxyStashMedia);

        await proxyStashMedia(req, res);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith({
          error: "Invalid path parameter",
        });
      }
    });

    it("proxies every allowlisted shape", async () => {
      const allowedPaths = [
        "/scene/12/screenshot?t=1780427975",
        "/scene/12/preview",
        "/scene/12/webp",
        "/scene/12/vtt/thumbs",
        "/scene/12/vtt/sprite",
        "/scene/12/vtt/chapter",
        "/scene/2587/scene_marker/429/screenshot",
        "/scene/2587/scene_marker/429/preview",
        "/scene/2587/scene_marker/429/stream",
        "/performer/6225/image?t=1771565524&default=true",
        "/studio/874/image?t=1",
        "/tag/193/image",
        "/group/131/frontimage?t=1&default=true",
        "/group/32/backimage",
        "/gallery/5/cover?t=1761756397",
        "/image/1/thumbnail",
        "/image/1/preview",
        "/image/1/image?t=1",
      ];

      for (const path of allowedPaths) {
        vi.clearAllMocks();
        await restoreDefaults();
        setupHttpGetSuccess();

        const req = reqFor(proxyStashMedia, {
          query: { path, instanceId: "inst-a" },
          user: USER,
        });
        const res = resFor(proxyStashMedia);

        await proxyStashMedia(req, res);

        expect(res.status, path).not.toHaveBeenCalledWith(400);
        expect(mockHttpGet, path).toHaveBeenCalledTimes(1);
        const url = must(mockHttpGet.mock.calls[0])[0];
        expect(url.startsWith(`http://stash:9999${path.split("?")[0]}?`)).toBe(
          true
        );
        expect(url.endsWith("apikey=test-api-key")).toBe(true);
      }
    });
  });

  // ===========================================================================
  // The queue for Stash's six slots: refusals answer 503 in the central shape
  // ===========================================================================

  describe("the media proxy queue", () => {
    const THUMBNAIL = { path: "/image/1/thumbnail", instanceId: "inst-a" };

    /** A request for the thumbnail as USER. */
    const thumbnailReq = () =>
      reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER });

    /** A response that can wait in the queue, which listens for its close. */
    const queuedRes = () =>
      Object.assign(resFor(proxyStashMedia), { once: vi.fn(), off: vi.fn() });

    /**
     * Six transfers that do not finish, so every slot is taken; the returned
     * function finishes them, and the queued requests are then served.
     */
    async function holdEverySlot(): Promise<() => void> {
      const finish: ((error: Error | null) => void)[] = [];
      for (let i = 0; i < 6; i++) {
        mockPipeline.mockImplementationOnce((_source, destination, done) => {
          finish.push(done);
          return destination;
        });
        await proxyStashMedia(thumbnailReq(), resFor(proxyStashMedia));
      }
      expect(mediaProxyLimiter.activeCount).toBe(6);
      return () => {
        for (const done of finish) done(null);
      };
    }

    /** Waits (on real ticks) until `count` requests are queued. */
    async function untilQueued(count: number): Promise<void> {
      for (let i = 0; i < 1000; i++) {
        if (mediaProxyLimiter.queuedCount >= count) break;
        await new Promise<void>((resolve) => {
          setImmediate(resolve);
        });
      }
      expect(mediaProxyLimiter.queuedCount).toBe(count);
    }

    /** What the handler rejected with, answered by the central handler. */
    async function answerThroughErrorHandler(
      req: ReturnType<typeof thumbnailReq>,
      res: ReturnType<typeof queuedRes>,
      answer: Promise<unknown>
    ) {
      const error = await answer;
      expect(error).toBeInstanceOf(ServiceUnavailableError);
      errorHandler(error, req, res, vi.fn());
    }

    it("a full queue answers 503 with Retry-After: 1 in the central shape", async () => {
      setupHttpGetSuccess();
      const finish = await holdEverySlot();
      const waiting = Array.from({ length: 300 }, () =>
        proxyStashMedia(thumbnailReq(), queuedRes())
      );
      await untilQueued(300);

      const req = thumbnailReq();
      const res = queuedRes();
      await answerThroughErrorHandler(
        req,
        res,
        proxyStashMedia(req, res).then(
          () => undefined,
          (error: unknown) => error
        )
      );

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.setHeader).toHaveBeenCalledWith("Retry-After", "1");
      expect(res._getErrorBody().errorType).toBe("SERVICE_UNAVAILABLE");
      expect(mediaProxyLimiter.queuedCount).toBe(300);

      // The waiting ones are served once the slots free
      mockHttpGet.mockClear();
      finish();
      await Promise.all(waiting);
      expect(mockHttpGet).toHaveBeenCalledTimes(300);
      expect(mediaProxyLimiter.queuedCount).toBe(0);
      expect(mediaProxyLimiter.activeCount).toBe(0);
    });

    it("a queue wait past the limit answers 503", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        setupHttpGetSuccess();
        const finish = await holdEverySlot();
        const req = thumbnailReq();
        const res = queuedRes();
        const answer = proxyStashMedia(req, res).then(
          () => undefined,
          (error: unknown) => error
        );
        await untilQueued(1);

        await vi.advanceTimersByTimeAsync(29_999);
        expect(mediaProxyLimiter.queuedCount).toBe(1);
        await vi.advanceTimersByTimeAsync(1);

        await answerThroughErrorHandler(req, res, answer);
        expect(res.status).toHaveBeenCalledWith(503);
        expect(res.setHeader).toHaveBeenCalledWith("Retry-After", "1");
        expect(res._getErrorBody().errorType).toBe("SERVICE_UNAVAILABLE");
        expect(mediaProxyLimiter.queuedCount).toBe(0);
        // Stash never saw the refused request
        expect(mockHttpGet).toHaveBeenCalledTimes(6);

        finish();
        expect(mediaProxyLimiter.activeCount).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // ===========================================================================
  // Stash failing before it answers: 502 and 504 in the central error shape
  // ===========================================================================

  describe("Stash failing", () => {
    const THUMBNAIL = { path: "/image/1/thumbnail", instanceId: "inst-a" };

    it("Stash's 401 on a thumbnail answers 502 and drains Stash's body (resume()), freeing the slot", async () => {
      const { mockProxyRes } = setupHttpGetSuccess();
      mockProxyRes.statusCode = 401;
      mockProxyRes.resume = vi.fn();

      const res = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(502);
      expect(res._getBody()).toEqual({
        error: "Stash could not serve this media",
        errorType: "BAD_GATEWAY",
      });
      expect(mockProxyRes.resume).toHaveBeenCalledTimes(1);
      // Stash's body is not piped to the browser
      expect(mockPipeline).not.toHaveBeenCalled();

      // The slot is free: seven more requests all reach Stash (the seventh
      // hangs if the failed one kept its slot)
      setupHttpGetSuccess();
      mockHttpGet.mockClear();
      for (let i = 0; i < 7; i++) {
        await proxyStashMedia(
          reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER }),
          resFor(proxyStashMedia)
        );
      }
      expect(mockHttpGet).toHaveBeenCalledTimes(7);
    });

    it("Stash's 404 answers 404 in the central shape", async () => {
      const { mockProxyRes } = setupHttpGetSuccess();
      mockProxyRes.statusCode = 404;
      mockProxyRes.resume = vi.fn();

      const res = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res._getBody()).toEqual({
        error: "Not found",
        errorType: "NOT_FOUND",
      });
    });

    it("a 206 passes through with its status", async () => {
      const { mockProxyRes } = setupHttpGetSuccess();
      mockProxyRes.statusCode = 206;

      const res = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER }),
        res
      );

      expect(res.status).toHaveBeenCalledWith(206);
      expect(mockPipeline).toHaveBeenCalledTimes(1);
    });

    it("a connect error before headers answers 502 JSON in the central shape", async () => {
      const handlers = new Map<string, (error: Error) => void>();
      const proxyReq: FakeProxyReq = {
        destroyed: false,
        destroy: vi.fn(),
        on: vi.fn((event, cb) => {
          handlers.set(event, cb);
        }),
        setTimeout: vi.fn(),
      };
      mockHttpGet.mockReturnValue(proxyReq);

      const res = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER }),
        res
      );
      must(
        handlers.get("error"),
        "an error handler"
      )(new Error("ECONNREFUSED"));

      expect(res.status).toHaveBeenCalledWith(502);
      expect(res._getBody()).toEqual({
        error: "Stash could not serve this media",
        errorType: "BAD_GATEWAY",
      });
    });

    it("the timeout before headers answers 504 in the central shape", async () => {
      let onTimeout: (() => void) | undefined;
      const proxyReq: FakeProxyReq = {
        destroyed: false,
        destroy: vi.fn(),
        on: vi.fn(),
        setTimeout: vi.fn((_ms, cb) => {
          onTimeout = cb;
        }),
      };
      mockHttpGet.mockReturnValue(proxyReq);

      const res = resFor(proxyStashMedia);
      await proxyStashMedia(
        reqFor(proxyStashMedia, { query: THUMBNAIL, user: USER }),
        res
      );
      must(onTimeout, "a timeout handler")();

      expect(res.status).toHaveBeenCalledWith(504);
      expect(res._getBody()).toEqual({
        error: "Stash did not answer",
        errorType: "GATEWAY_TIMEOUT",
      });
      expect(proxyReq.destroy).toHaveBeenCalled();
    });
  });
});
