import { afterAll, beforeAll, describe, expect, it } from "vitest";
import prisma from "../../prisma/singleton.js";
import { galleryQueryBuilder } from "../../services/GalleryQueryBuilder.js";
import { groupQueryBuilder } from "../../services/GroupQueryBuilder.js";
import { imageQueryBuilder } from "../../services/ImageQueryBuilder.js";
import { sceneQueryBuilder } from "../../services/SceneQueryBuilder.js";
import { parseListRequest } from "../../utils/listRequest.js";

const describeWithDb = process.env.DATABASE_URL ? describe : describe.skip;

/**
 * "Holds one of my favourites" filters (`favoriteMemberClause`): galleries
 * by image and scene, collections by scene, scenes by collection and
 * gallery, images by gallery. Sent through the wire parser.
 *
 * Every kind has rows 1 to 5 on fm-x and 1 on fm-y, and each relation links
 * row n to row n on the same instance, row 5 to nothing. The viewer
 * favourited every kind's 1, 2 (deleted), 3 (hidden by them) on fm-x; the
 * other user favourited 4 on fm-x. So only row 1 on fm-x holds a favourite
 * the viewer can see; every other row is its negation, the namesake on fm-y
 * and the row linked to nothing included. Only
 * the held kind has a deleted and a hidden row, so the lists stay whole.
 */
const X = "fm-x";
const Y = "fm-y";
const PREFIX = "fm-it";
const id = (n: number) => String(7996000 + n);
const KEYS = [
  { n: 1, instance: X },
  { n: 2, instance: X },
  { n: 3, instance: X },
  { n: 4, instance: X },
  { n: 5, instance: X },
  { n: 1, instance: Y },
];
const LINKS = KEYS.filter(({ n }) => n !== 5);

type Kind = "scene" | "group" | "gallery" | "image";

describeWithDb("lists by a favourite they hold", () => {
  let viewer = 0;
  let other = 0;

  async function removeRows(): Promise<void> {
    await prisma.user.deleteMany({
      where: { username: { startsWith: PREFIX } },
    });
    const where = { stashInstanceId: { in: [X, Y] } };
    await prisma.stashImage.deleteMany({ where });
    await prisma.stashGallery.deleteMany({ where });
    await prisma.stashGroup.deleteMany({ where });
    await prisma.stashScene.deleteMany({ where });
  }

  /** Marks one kind's row 2 deleted and row 3 hidden, for the kind held */
  async function retire(kind: Kind): Promise<void> {
    const where = { id: id(2), stashInstanceId: X };
    const data = { deletedAt: new Date() };
    if (kind === "scene") await prisma.stashScene.updateMany({ where, data });
    if (kind === "group") await prisma.stashGroup.updateMany({ where, data });
    if (kind === "gallery")
      await prisma.stashGallery.updateMany({ where, data });
    if (kind === "image") await prisma.stashImage.updateMany({ where, data });
    await prisma.userExcludedEntity.create({
      data: {
        userId: viewer,
        entityType: kind,
        entityId: id(3),
        instanceId: X,
        reason: "hidden",
      },
    });
  }

  async function restore(kind: Kind): Promise<void> {
    const where = { id: id(2), stashInstanceId: X };
    const data = { deletedAt: null };
    if (kind === "scene") await prisma.stashScene.updateMany({ where, data });
    if (kind === "group") await prisma.stashGroup.updateMany({ where, data });
    if (kind === "gallery")
      await prisma.stashGallery.updateMany({ where, data });
    if (kind === "image") await prisma.stashImage.updateMany({ where, data });
    await prisma.userExcludedEntity.deleteMany({ where: { userId: viewer } });
  }

  /** The rows a filter lists, as "n@instance"; the count is checked */
  async function listed(
    kind: Kind,
    filter: Record<string, unknown>,
    userId = viewer
  ): Promise<string[]> {
    const options = { userId, allowedInstanceIds: [X, Y] };
    const body = { filter: { per_page: 250 }, [`${kind}_filter`]: filter };
    const { items, total } =
      kind === "scene"
        ? await sceneQueryBuilder.execute({
            ...options,
            request: parseListRequest("scene", body, { userId }),
          })
        : kind === "group"
          ? await groupQueryBuilder.execute({
              ...options,
              request: parseListRequest("group", body, { userId }),
            })
          : kind === "gallery"
            ? await galleryQueryBuilder.execute({
                ...options,
                request: parseListRequest("gallery", body, { userId }),
              })
            : await imageQueryBuilder.execute({
                ...options,
                request: parseListRequest("image", body, { userId }),
              });
    expect(total).toBe(items.length);
    return items
      .map((row) => `${Number(row.id) - 7996000}@${row.instanceId}`)
      .sort();
  }

  beforeAll(async () => {
    await removeRows();
    const makeUser = async (name: string) =>
      (
        await prisma.user.create({
          data: {
            username: `${PREFIX}-${name}`,
            password: "not-a-real-hash",
            role: "USER",
          },
        })
      ).id;
    viewer = await makeUser("viewer");
    other = await makeUser("other");

    const rows = KEYS.map(({ n, instance }) => ({
      id: id(n),
      stashInstanceId: instance,
    }));
    const named = rows.map((row) => ({ ...row, name: `FM ${row.id}` }));
    await prisma.stashScene.createMany({ data: rows });
    await prisma.stashGroup.createMany({ data: named });
    await prisma.stashGallery.createMany({ data: rows });
    await prisma.stashImage.createMany({ data: rows });

    const key = ({ n, instance }: { n: number; instance: string }) => ({
      scene: { sceneId: id(n), sceneInstanceId: instance },
      group: { groupId: id(n), groupInstanceId: instance },
      gallery: { galleryId: id(n), galleryInstanceId: instance },
      image: { imageId: id(n), imageInstanceId: instance },
    });
    const keys = LINKS.map(key);
    await prisma.sceneGroup.createMany({
      data: keys.map((k) => ({ ...k.scene, ...k.group })),
    });
    await prisma.sceneGallery.createMany({
      data: keys.map((k) => ({ ...k.scene, ...k.gallery })),
    });
    await prisma.imageGallery.createMany({
      data: keys.map((k) => ({ ...k.image, ...k.gallery })),
    });

    const favourites = [
      { userId: viewer, n: 1 },
      { userId: viewer, n: 2 },
      { userId: viewer, n: 3 },
      { userId: other, n: 4 },
    ].map(({ userId, n }) => ({
      n,
      row: { userId, instanceId: X, favorite: true },
    }));
    await prisma.sceneRating.createMany({
      data: favourites.map(({ n, row }) => ({ ...row, sceneId: id(n) })),
    });
    await prisma.groupRating.createMany({
      data: favourites.map(({ n, row }) => ({ ...row, groupId: id(n) })),
    });
    await prisma.galleryRating.createMany({
      data: favourites.map(({ n, row }) => ({ ...row, galleryId: id(n) })),
    });
    await prisma.imageRating.createMany({
      data: favourites.map(({ n, row }) => ({ ...row, imageId: id(n) })),
    });
  });

  afterAll(removeRows);

  it.each([
    { list: "gallery", field: "hasFavoriteImage", member: "image" },
    { list: "gallery", field: "scene_favorite", member: "scene" },
    { list: "group", field: "scene_favorite", member: "scene" },
    { list: "scene", field: "group_favorite", member: "group" },
    { list: "scene", field: "gallery_favorite", member: "gallery" },
    { list: "image", field: "gallery_favorite", member: "gallery" },
  ] as const)(
    "$list $field: only a live, visible favourite of the viewer's on its own instance counts; false is the rest",
    async ({ list, field, member }) => {
      await retire(member);
      try {
        expect(await listed(list, { [field]: true })).toEqual([`1@${X}`]);
        expect(await listed(list, { [field]: false })).toEqual(
          [`2@${X}`, `3@${X}`, `4@${X}`, `5@${X}`, `1@${Y}`].sort()
        );
        // The other user's own favourite, and nothing of the viewer's
        expect(await listed(list, { [field]: true }, other)).toEqual([
          `4@${X}`,
        ]);
      } finally {
        await restore(member);
      }
    }
  );
});
