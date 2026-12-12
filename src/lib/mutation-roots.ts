import { TAG_NAME } from "~constants"

/**
 * The subtrees a batch of mutation records asks the annotator to walk.
 *
 * One batch names the same subtree many times: a player that rewrites a cue
 * reports the removed and the added node, a container that gains siblings
 * reports each of them, and several character-data edits in one block report
 * that block repeatedly. Walking every root on its own re-reads the same text
 * and rebuilds the same reading indexes, so roots another root already covers
 * are dropped.
 */
export function collectMutationRoots(mutations: MutationRecord[]): Node[] {
  const roots = new Set<Node>()

  const add = (node: Node | null | undefined) => {
    if (!node || node.nodeName === TAG_NAME.toUpperCase()) {
      return
    }
    roots.add(node)
  }

  for (const mutation of mutations) {
    if (mutation.type === "childList") {
      for (const node of mutation.addedNodes) {
        add(node)
      }
    } else if (mutation.type === "characterData") {
      add(mutation.target.parentElement)
    }
  }

  const all = [...roots]
  return all.filter(
    (root) => !all.some((other) => other !== root && other.contains(root))
  )
}
