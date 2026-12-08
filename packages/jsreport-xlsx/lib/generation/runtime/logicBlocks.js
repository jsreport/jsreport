const { assertOk } = require('../../generationUtils')

module.exports.createLogicBlocks = createLogicBlocks

// keeps the tree of the logic block items (loops, conditions) evaluated while the data template
// is rendered, nested items are put as children of its parent item
function createLogicBlocks () {
  const items = []
  // the last item registered for each hierarchyId, for the top level and for the children of each item.
  // the parent of an item is the last registered item of its parent hierarchyId, so we can find it
  // without searching in the items
  const lastTopItems = new Map()
  const lastChildItems = new WeakMap()
  // the arguments (data and hash options written by the user) of the logic blocks,
  // they are evaluated once before the calls of the logic block
  const argsByKey = new Map()

  const getArgsKey = (hierarchyId, loopPath) => {
    return `${hierarchyId}|${loopPath ?? ''}`
  }

  return {
    setArgs (hierarchyId, loopPath, args) {
      argsByKey.set(getArgsKey(hierarchyId, loopPath), args)
    },
    getArgs (hierarchyId, loopPath) {
      return argsByKey.get(getArgsKey(hierarchyId, loopPath))
    },
    // puts the item in the tree (as child of its parent) and assigns its id. the hierarchyId is the
    // position of the block in the template, the id is the position of the item in the tree (the same
    // block can be evaluated many times, for example when it is inside a loop)
    register (logicBlockItem) {
      const parentLogicBlockItem = getParentItem(lastTopItems, lastChildItems, logicBlockItem.hierarchyId)
      const container = parentLogicBlockItem != null ? parentLogicBlockItem.children : items

      logicBlockItem.id = `${parentLogicBlockItem != null ? `${parentLogicBlockItem.id}#` : ''}${container.length}`

      container.push(logicBlockItem)

      let lastItems = lastTopItems

      if (parentLogicBlockItem != null) {
        lastItems = lastChildItems.get(parentLogicBlockItem)

        if (lastItems == null) {
          lastItems = new Map()
          lastChildItems.set(parentLogicBlockItem, lastItems)
        }
      }

      lastItems.set(logicBlockItem.hierarchyId, logicBlockItem)
    }
  }
}

function getParentItem (lastTopItems, lastChildItems, hierarchyId) {
  assertOk(typeof hierarchyId === 'string', 'hierarchyId should be a string')

  const idParts = hierarchyId.split('#')
  let lastItems = lastTopItems
  let targetId = ''
  let item

  for (let i = 0; i < idParts.length - 1; i++) {
    targetId = i === 0 ? idParts[i] : `${targetId}#${idParts[i]}`
    item = lastItems?.get(targetId)

    if (item == null) {
      return
    }

    lastItems = lastChildItems.get(item)
  }

  return item
}
