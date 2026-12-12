// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"

import { collectMutationRoots } from "~lib/mutation-roots"

function childList(...nodes: Node[]): MutationRecord {
  return {
    type: "childList",
    addedNodes: nodes as unknown as NodeList
  } as MutationRecord
}

function characterData(target: Node): MutationRecord {
  return { type: "characterData", target } as MutationRecord
}

describe("collectMutationRoots", () => {
  it("keeps one root when added nodes nest", () => {
    const parent = document.createElement("div")
    const child = document.createElement("span")
    parent.appendChild(child)

    expect(collectMutationRoots([childList(parent), childList(child)])).toEqual(
      [parent]
    )
  })

  it("keeps one root for several edits in one block", () => {
    const block = document.createElement("p")
    const first = document.createTextNode("一")
    const second = document.createTextNode("二")
    block.append(first, second)

    expect(
      collectMutationRoots([characterData(first), characterData(second)])
    ).toEqual([block])
  })

  it("skips the annotator's own markup", () => {
    const wrapper = document.createElement("pya")

    expect(collectMutationRoots([childList(wrapper)])).toEqual([])
  })
})
