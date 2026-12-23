/**
 * ContentRestrictionsModal Component Tests (item 13)
 *
 * The modal edits two lists per restrictable type (Show only, Always hide)
 * and one "Also hide items with no X" box per type:
 * - loads INCLUDE and EXCLUDE rows of one type into the two lists
 * - the box is disabled until a list has an item, defaults on with a
 *   Show-only list and off with only an Always-hide list, and a hand-set
 *   value survives later list edits
 * - saves one row per non-empty list with the type's box value on both
 * - notes ids that are in both lists (Always hide wins)
 * - never saves over a load that failed (CS-11): Save stays off and the
 *   banner offers Retry; a list the server could not read also offers a
 *   confirmed Clear all restrictions
 * - a Show-only list emptied by a server's deletion warns, and Save waits
 *   until the admin adds items or removes it
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../src/api";
import ContentRestrictionsModal from "../../../src/components/settings/ContentRestrictionsModal";
import { NAV_DEFINITIONS } from "../../../src/constants/navigation";
import { ShortcutScopeProvider } from "../../../src/contexts/ShortcutScopeContext";

const { mockApiGet, mockApiPut, mockApiDelete } = vi.hoisted(() => ({
  mockApiGet: vi.fn(),
  mockApiPut: vi.fn(),
  mockApiDelete: vi.fn(),
}));

// The three calls are stubbed; the rest (ApiError, getErrorMessage) is real
vi.mock("../../../src/api", async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  apiGet: mockApiGet,
  apiPut: mockApiPut,
  apiDelete: mockApiDelete,
}));

// A <select multiple> stands in for SearchableSelect: named by its
// placeholder, keyed by entityType, with a fixed option list.
vi.mock("../../../src/components/ui/SearchableSelect", () => ({
  default: ({
    entityType,
    value,
    onChange,
    placeholder,
  }: {
    entityType: string;
    value: string | string[];
    onChange: (v: string | string[]) => void;
    placeholder?: string;
  }) => (
    <select
      multiple
      aria-label={placeholder}
      data-entity-type={entityType}
      value={Array.isArray(value) ? value : [value]}
      onChange={(e) =>
        onChange(
          Array.from(e.target.options)
            .filter((o) => o.selected)
            .map((o) => o.value)
        )
      }
    >
      {["1:A", "2:A", "3:A"].map((id) => (
        <option key={id} value={id}>
          {id}
        </option>
      ))}
    </select>
  ),
}));

const user = { id: 1, username: "restricted" };

function showOnly(label: string): HTMLSelectElement {
  return screen.getByRole("listbox", {
    name: `Show only these ${label}...`,
  });
}

function alwaysHide(label: string): HTMLSelectElement {
  return screen.getByRole("listbox", {
    name: `Always hide these ${label}...`,
  });
}

function noItemsBox(label: string): HTMLInputElement {
  return screen.getByRole("checkbox", {
    name: `Also hide items with no ${label}`,
  });
}

function selected(select: HTMLSelectElement): string[] {
  return Array.from(select.options)
    .filter((o) => o.selected)
    .map((o) => o.value);
}

function pick(select: HTMLSelectElement, values: string[]) {
  for (const option of Array.from(select.options)) {
    option.selected = values.includes(option.value);
  }
  fireEvent.change(select);
}

/** Opens every section the editor starts collapsed */
async function openSections() {
  for (const name of ["Collections", "Tags", "Studios", "Galleries"]) {
    const toggle = await screen.findByRole("button", { name });
    if (toggle.getAttribute("aria-expanded") === "false") {
      fireEvent.click(toggle);
    }
  }
}

async function renderLoaded(
  restrictions: Array<{
    entityType: string;
    mode: string;
    entityIds: string[] | null;
    unreadable?: boolean;
    restrictEmpty: boolean;
  }> = []
) {
  mockApiGet.mockResolvedValue({
    restrictions: restrictions.map((r) => ({ unreadable: false, ...r })),
  });
  const onClose = vi.fn();
  const onSave = vi.fn();
  render(
    <ContentRestrictionsModal user={user} onClose={onClose} onSave={onSave} />
  );
  await openSections();
  return { onClose, onSave };
}

describe("ContentRestrictionsModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiPut.mockResolvedValue({ success: true });
  });

  it("saves a section switch independently of the content lists", async () => {
    await renderLoaded();
    const galleries = screen.getByRole("switch", {
      name: "Show Galleries section",
    });
    expect(galleries).toBeChecked();
    fireEvent.click(galleries);
    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));
    await waitFor(() =>
      expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
        hiddenSections: ["galleries"],
        restrictions: [],
      })
    );
  });

  it("lists the other navigation sections and collapses filters while reordering", async () => {
    await renderLoaded();
    expect(
      screen.getByRole("switch", { name: "Show Images section" })
    ).toBeChecked();
    const handle = screen.getByRole("button", { name: "Reorder Recommended" });
    const target = screen
      .getByRole("button", { name: "Reorder Collections" })
      .closest("[data-section-panel]");
    if (!target) throw new Error("Missing Collections panel");
    const setDragImage = vi.fn();
    const dataTransfer = { setData: vi.fn(), setDragImage };
    fireEvent.dragStart(handle, { dataTransfer });
    expect(setDragImage).toHaveBeenCalledWith(
      handle.closest("[data-section-panel]"),
      expect.any(Number),
      expect.any(Number)
    );
    expect(
      screen.queryByRole("listbox", { name: "Show only these tags..." })
    ).toBeNull();
    const hoverBelow = new Event("dragover", {
      bubbles: true,
      cancelable: true,
    });
    Object.assign(hoverBelow, { clientY: 1, dataTransfer });
    fireEvent(target, hoverBelow);
    expect(target.nextElementSibling).toHaveAttribute("data-section-drop-gap");

    fireEvent.dragOver(target, { dataTransfer });
    const insertionGap = target.previousElementSibling;
    if (!insertionGap) throw new Error("Missing drop gap");
    expect(insertionGap).toHaveAttribute("data-section-drop-gap");
    fireEvent.drop(insertionGap, { dataTransfer });
    expect(target.previousElementSibling).not.toHaveAttribute(
      "data-section-drop-gap"
    );
    expect(screen.getByRole("button", { name: "Tags" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));
    await waitFor(() =>
      expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
        hiddenSections: [],
        restrictions: [],
        sectionOrder: [
          "scenes",
          "performers",
          "studios",
          "tags",
          "recommended",
          "groups",
          "galleries",
          "images",
          "playlists",
          "clips",
        ],
      })
    );
  });

  it("starts in the menu's order, collapsed, with each type's lists counted", async () => {
    mockApiGet.mockResolvedValue({
      restrictions: [
        {
          entityType: "tags",
          mode: "INCLUDE",
          entityIds: ["1:A", "2:A"],
          unreadable: false,
          restrictEmpty: true,
        },
        {
          entityType: "tags",
          mode: "EXCLUDE",
          entityIds: ["3:A"],
          unreadable: false,
          restrictEmpty: true,
        },
      ],
    });
    render(<ContentRestrictionsModal user={user} onClose={vi.fn()} />);

    const handles = await screen.findAllByRole("button", { name: /^Reorder / });
    expect(handles.map((h) => h.getAttribute("aria-label"))).toEqual(
      NAV_DEFINITIONS.map(({ name }) => `Reorder ${name}`)
    );
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(
      screen.getByText("Show only: 2, Always hide: 1")
    ).toBeInTheDocument();
    expect(screen.getAllByText("No restrictions")).toHaveLength(3);
  });

  it("opens a type whose emptied Show-only list keeps Save off", async () => {
    mockApiGet.mockResolvedValue({
      restrictions: [
        {
          entityType: "studios",
          mode: "INCLUDE",
          entityIds: [],
          unreadable: false,
          restrictEmpty: true,
        },
      ],
    });
    render(<ContentRestrictionsModal user={user} onClose={vi.fn()} />);
    const studios = await screen.findByRole("button", { name: "Studios" });
    expect(studios).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(studios);
    expect(screen.getByText(/Open this section to fix it/)).toBeInTheDocument();
  });

  it("loads INCLUDE and EXCLUDE rows of one type into the two lists", async () => {
    await renderLoaded([
      {
        entityType: "tags",
        mode: "INCLUDE",
        entityIds: ["1:A"],
        restrictEmpty: false,
      },
      {
        entityType: "tags",
        mode: "EXCLUDE",
        entityIds: ["2:A"],
        restrictEmpty: false,
      },
    ]);

    expect(mockApiGet).toHaveBeenCalledWith("/user/1/restrictions");
    expect(selected(showOnly("tags"))).toEqual(["1:A"]);
    expect(selected(alwaysHide("tags"))).toEqual(["2:A"]);
    // The stored value wins over the default (a Show-only list would default on)
    expect(noItemsBox("tags").checked).toBe(false);
    expect(noItemsBox("tags").disabled).toBe(false);
    // Other types stay empty and disabled
    expect(selected(showOnly("studios"))).toEqual([]);
    expect(noItemsBox("studios").disabled).toBe(true);
  });

  it("box is disabled with both lists empty, ticks itself when the first Show-only item is added, stays unticked with only Always-hide items", async () => {
    await renderLoaded();

    expect(noItemsBox("tags").disabled).toBe(true);
    expect(noItemsBox("tags").checked).toBe(false);

    pick(showOnly("tags"), ["1:A"]);
    expect(noItemsBox("tags").disabled).toBe(false);
    expect(noItemsBox("tags").checked).toBe(true);

    pick(alwaysHide("studios"), ["2:A"]);
    expect(noItemsBox("studios").disabled).toBe(false);
    expect(noItemsBox("studios").checked).toBe(false);
  });

  it("a hand-set box value survives later list edits", async () => {
    await renderLoaded();

    pick(showOnly("tags"), ["1:A"]);
    expect(noItemsBox("tags").checked).toBe(true);

    fireEvent.click(noItemsBox("tags"));
    expect(noItemsBox("tags").checked).toBe(false);

    pick(showOnly("tags"), ["1:A", "3:A"]);
    expect(noItemsBox("tags").checked).toBe(false);
  });

  it("saves one row per non-empty list with the type's box value on both", async () => {
    const { onSave, onClose } = await renderLoaded();

    pick(showOnly("tags"), ["1:A"]);
    pick(alwaysHide("tags"), ["2:A"]);

    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));

    await waitFor(() => expect(mockApiPut).toHaveBeenCalledTimes(1));
    expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
      hiddenSections: [],
      restrictions: [
        {
          entityType: "tags",
          mode: "INCLUDE",
          entityIds: ["1:A"],
          restrictEmpty: true,
        },
        {
          entityType: "tags",
          mode: "EXCLUDE",
          entityIds: ["2:A"],
          restrictEmpty: true,
        },
      ],
    });
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
  });

  it("saves the stored box value for a type whose lists were kept", async () => {
    await renderLoaded([
      {
        entityType: "studios",
        mode: "EXCLUDE",
        entityIds: ["3:A"],
        restrictEmpty: true,
      },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));

    await waitFor(() => expect(mockApiPut).toHaveBeenCalledTimes(1));
    expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
      hiddenSections: [],
      restrictions: [
        {
          entityType: "studios",
          mode: "EXCLUDE",
          entityIds: ["3:A"],
          restrictEmpty: true,
        },
      ],
    });
  });

  it("shows an overlap note when an id is in both lists", async () => {
    await renderLoaded();

    expect(screen.queryByText(/in both lists/)).not.toBeInTheDocument();

    pick(showOnly("tags"), ["1:A", "2:A"]);
    pick(alwaysHide("tags"), ["2:A"]);

    expect(screen.getByText(/in both lists/)).toBeInTheDocument();
  });

  it("counts several overlapping ids in the note", async () => {
    await renderLoaded();

    pick(showOnly("studios"), ["1:A", "2:A"]);
    pick(alwaysHide("studios"), ["1:A", "2:A"]);

    expect(
      screen.getByText(/2 items are in both lists: Always hide wins/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/1 item is in both/)).not.toBeInTheDocument();

    pick(alwaysHide("studios"), ["2:A"]);
    expect(
      screen.getByText(/1 item is in both lists: Always hide wins/)
    ).toBeInTheDocument();
  });

  it("ignores rows of an unknown type or mode and keeps the rest", async () => {
    await renderLoaded([
      {
        entityType: "performers",
        mode: "INCLUDE",
        entityIds: ["1:A"],
        restrictEmpty: true,
      },
      {
        entityType: "tags",
        mode: "SOMETIMES",
        entityIds: ["1:A"],
        restrictEmpty: true,
      },
      {
        entityType: "groups",
        mode: "EXCLUDE",
        entityIds: ["3"],
        restrictEmpty: true,
      },
    ]);

    // Unknown type and unknown mode: nothing loaded, box untouched
    expect(selected(showOnly("tags"))).toEqual([]);
    expect(noItemsBox("tags").checked).toBe(false);
    expect(noItemsBox("tags").disabled).toBe(true);
    expect(noItemsBox("collections").checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));

    // Only the known row is saved back
    await waitFor(() => expect(mockApiPut).toHaveBeenCalledTimes(1));
    expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
      hiddenSections: [],
      restrictions: [
        {
          entityType: "groups",
          mode: "EXCLUDE",
          entityIds: ["3"],
          restrictEmpty: true,
        },
      ],
    });
  });

  it("starts empty when the server sends no restriction list", async () => {
    mockApiGet.mockResolvedValue({});
    render(<ContentRestrictionsModal user={user} onClose={vi.fn()} />);

    await openSections();
    for (const label of ["collections", "tags", "studios", "galleries"]) {
      expect(selected(showOnly(label))).toEqual([]);
      expect(noItemsBox(label).disabled).toBe(true);
    }
  });

  it("after a failed restrictions load, Save is disabled and Retry reloads", async () => {
    mockApiGet
      .mockRejectedValueOnce(new api.ApiError("Database busy", 503))
      .mockResolvedValueOnce({
        restrictions: [
          {
            entityType: "tags",
            mode: "INCLUDE",
            entityIds: ["1:A"],
            restrictEmpty: true,
          },
        ],
      });
    const onClose = vi.fn();
    render(<ContentRestrictionsModal user={user} onClose={onClose} />);

    expect(await screen.findByText("Database busy")).toBeInTheDocument();
    expect(
      screen.queryByText("Loading restrictions...")
    ).not.toBeInTheDocument();
    const save = screen.getByRole("button", { name: "Save Restrictions" });
    expect(save).toBeDisabled();
    // No editor with empty lists that would stand for the user's restrictions
    expect(
      screen.queryByRole("listbox", { name: "Show only these tags..." })
    ).not.toBeInTheDocument();
    fireEvent.click(save);
    expect(mockApiPut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await openSections();
    expect(selected(showOnly("tags"))).toEqual(["1:A"]);
    expect(mockApiGet).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Database busy")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Restrictions" })
    ).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("an unreadable list offers Clear all restrictions, which calls DELETE after the admin confirms", async () => {
    mockApiGet
      .mockResolvedValueOnce({
        restrictions: [
          {
            entityType: "tags",
            mode: "INCLUDE",
            entityIds: ["1:A"],
            unreadable: false,
            restrictEmpty: true,
          },
          {
            entityType: "studios",
            mode: "EXCLUDE",
            entityIds: null,
            unreadable: true,
            restrictEmpty: false,
          },
        ],
      })
      .mockResolvedValueOnce({ restrictions: [] });
    mockApiDelete.mockResolvedValue({ success: true });
    const onClose = vi.fn();
    render(<ContentRestrictionsModal user={user} onClose={onClose} />);

    // Editing stays blocked: no lists, Save off
    expect(
      await screen.findByText(
        "The stored Studios Always hide list could not be read."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Restrictions" })
    ).toBeDisabled();
    expect(
      screen.queryByRole("listbox", { name: "Show only these tags..." })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();

    // Asks first; cancelling deletes nothing
    fireEvent.click(
      screen.getByRole("button", { name: "Clear all restrictions" })
    );
    const dialog = screen.getByRole("dialog", {
      name: "Clear all restrictions?",
    });
    expect(dialog).toHaveTextContent(
      /restricted then sees everything on their servers except what they hid/
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(mockApiDelete).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("dialog", { name: "Clear all restrictions?" })
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Clear all restrictions" })
    );
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Clear all restrictions?" })
      ).getByRole("button", {
        name: "Clear all restrictions",
      })
    );

    await waitFor(() =>
      expect(mockApiDelete).toHaveBeenCalledWith("/user/1/restrictions")
    );
    // The editor reloads, now empty and editable
    await openSections();
    expect(selected(showOnly("tags"))).toEqual([]);
    expect(mockApiGet).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole("button", { name: "Save Restrictions" })
    ).toBeEnabled();
    expect(mockApiPut).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("a failed Clear all restrictions keeps the editor blocked and shows the error", async () => {
    mockApiGet.mockResolvedValue({
      restrictions: [
        {
          entityType: "groups",
          mode: "INCLUDE",
          entityIds: null,
          unreadable: true,
          restrictEmpty: true,
        },
      ],
    });
    render(<ContentRestrictionsModal user={user} onClose={vi.fn()} />);
    mockApiDelete.mockRejectedValue(new Error("Database busy"));

    fireEvent.click(
      await screen.findByRole("button", { name: "Clear all restrictions" })
    );
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: "Clear all restrictions?" })
      ).getByRole("button", {
        name: "Clear all restrictions",
      })
    );

    expect(await screen.findByText("Database busy")).toBeInTheDocument();
    expect(
      screen.getByText(
        "The stored Collections Show only list could not be read."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Restrictions" })
    ).toBeDisabled();
  });

  it("an emptied Show-only list shows its warning and Save waits until the admin adds items or removes the list", async () => {
    await renderLoaded([
      {
        entityType: "tags",
        mode: "INCLUDE",
        entityIds: [],
        restrictEmpty: true,
      },
      {
        entityType: "studios",
        mode: "INCLUDE",
        entityIds: [],
        restrictEmpty: true,
      },
    ]);
    const save = screen.getByRole("button", { name: "Save Restrictions" });

    expect(
      screen.getByText(
        "Show only: nothing (every item was on a deleted server). This user sees no tags until you choose items or remove this list."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/This user sees no studios until you choose items/)
    ).toBeInTheDocument();
    expect(save).toBeDisabled();

    // Tags: the admin chooses items
    pick(showOnly("tags"), ["1:A"]);
    expect(
      screen.queryByText(/This user sees no tags/)
    ).not.toBeInTheDocument();
    expect(save).toBeDisabled();

    // Studios: the admin removes the list
    fireEvent.click(
      screen.getByRole("button", { name: "Remove the studios Show-only list" })
    );
    expect(
      screen.queryByText(/This user sees no studios/)
    ).not.toBeInTheDocument();
    expect(save).toBeEnabled();

    fireEvent.click(save);
    await waitFor(() => expect(mockApiPut).toHaveBeenCalledTimes(1));
    expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
      hiddenSections: [],
      restrictions: [
        {
          entityType: "tags",
          mode: "INCLUDE",
          entityIds: ["1:A"],
          restrictEmpty: true,
        },
      ],
    });
  });

  it("shows a generic load error when the failure has no message", async () => {
    mockApiGet.mockRejectedValue(new Error(""));
    render(<ContentRestrictionsModal user={user} onClose={vi.fn()} />);

    expect(
      await screen.findByText("Something went wrong. Please try again.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save Restrictions" })
    ).toBeDisabled();
  });

  it("keeps the modal open and shows the error when saving fails", async () => {
    const { onSave, onClose } = await renderLoaded();
    mockApiPut.mockRejectedValue(new Error("Transaction failed"));

    pick(alwaysHide("tags"), ["1:A"]);
    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));

    expect(await screen.findByText("Transaction failed")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Save Restrictions" })
    ).toBeEnabled();
    // A failed save keeps the loaded lists: nothing to retry
    expect(selected(alwaysHide("tags"))).toEqual(["1:A"]);
    expect(
      screen.queryByRole("button", { name: "Retry" })
    ).not.toBeInTheDocument();
  });

  it("shows a generic save error when the failure has no message", async () => {
    await renderLoaded();
    mockApiPut.mockRejectedValue(new Error(""));

    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));

    expect(
      await screen.findByText("Failed to save restrictions")
    ).toBeInTheDocument();
  });

  it("saves an empty list when every list is empty, then closes without onSave", async () => {
    mockApiGet.mockResolvedValue({ restrictions: [] });
    const onClose = vi.fn();
    render(<ContentRestrictionsModal user={user} onClose={onClose} />);
    await openSections();

    fireEvent.click(screen.getByRole("button", { name: "Save Restrictions" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockApiPut).toHaveBeenCalledWith("/user/1/restrictions", {
      hiddenSections: [],
      restrictions: [],
    });
  });

  it("Cancel and a click on the backdrop close the modal", async () => {
    const { onClose } = await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("Content Restrictions"));
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = screen.getByRole("dialog", {
      name: "Content Restrictions",
    }).parentElement as HTMLElement;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("describes the two lists and the administrator rule", async () => {
    await renderLoaded();

    expect(screen.getAllByText("Show only").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Always hide").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Administrators are never restricted/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/must match ALL/)).not.toBeInTheDocument();
    expect(screen.getByText("RECOMMENDED")).toBeInTheDocument();
  });
  describe("Dialog", () => {
    const renderInScopes = async () => {
      mockApiGet.mockResolvedValue({ restrictions: [] });
      const onClose = vi.fn();
      render(
        <ShortcutScopeProvider>
          <ContentRestrictionsModal
            user={user}
            onClose={onClose}
            onSave={vi.fn()}
          />
        </ShortcutScopeProvider>
      );
      await openSections();
      return onClose;
    };

    it("opens as a dialog named Content Restrictions", async () => {
      await renderInScopes();

      expect(
        screen.getByRole("dialog", { name: "Content Restrictions" })
      ).toBeInTheDocument();
    });

    it("Escape closes it", async () => {
      const onClose = await renderInScopes();

      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });

      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("Escape does nothing while saving", async () => {
      const onClose = await renderInScopes();
      mockApiPut.mockReturnValue(new Promise(() => {}));
      fireEvent.click(
        screen.getByRole("button", { name: "Save Restrictions" })
      );
      await waitFor(() => expect(mockApiPut).toHaveBeenCalled());

      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: "Escape",
      });

      expect(onClose).not.toHaveBeenCalled();
      expect(
        screen.getByRole("dialog", { name: "Content Restrictions" })
      ).toBeInTheDocument();
    });
  });
});
