import { updateDataDocument } from './automerge';
import type { DataDocument } from './automerge';
import type { AppData } from './document';
import { moveOrphanedItemsToInbox } from './mutations';

export function moveOrphanedItems(doc: DataDocument, data: AppData) {
  const moved = moveOrphanedItemsToInbox(data);
  return moved === data
    ? { doc, data }
    : { doc: updateDataDocument(doc, data, moved), data: moved };
}
