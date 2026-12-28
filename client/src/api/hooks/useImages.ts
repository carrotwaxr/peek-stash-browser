import {
  type QueryFunctionContext,
  keepPreviousData,
  skipToken,
  useQuery,
} from "@tanstack/react-query";
import { fetchListPage, libraryListTotal } from "../../utils/listQuery";
import { type LibrarySearchParams, libraryApi } from "../library";
import { queryKeys } from "../queryKeys";

/** One page of images: its key and its read, for the hook and a read ahead */
export const imageListQuery = (
  params: LibrarySearchParams<"image">,
  instanceId?: string
) => ({
  queryKey: queryKeys.images.list(
    instanceId,
    params as Record<string, unknown>
  ),
  queryFn: (context: QueryFunctionContext) =>
    fetchListPage(context, params, libraryListTotal("findImages"), (request) =>
      libraryApi.findImages(request, context.signal)
    ),
});

export function useImageList(
  params: LibrarySearchParams<"image"> | null,
  instanceId?: string
) {
  return useQuery({
    ...(params === null
      ? {
          queryKey: queryKeys.images.list(instanceId, {}),
          queryFn: skipToken,
        }
      : imageListQuery(params, instanceId)),
    // Keep the current results on screen while the next page loads; a page
    // change reuses the list's count (`fetchListPage`)
    placeholderData: keepPreviousData,
  });
}
