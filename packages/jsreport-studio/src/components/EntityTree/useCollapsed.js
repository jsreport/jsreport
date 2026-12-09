import { useState, useRef, useMemo, useCallback, useEffect } from 'react'
import storeMethods from '../../redux/methods'
import { checkIsGroupNode, checkIsGroupEntityNode } from '../../helpers/checkEntityTreeNodes'
import getEntityTreeCollapsedDefaultValue from '../../helpers/getEntityTreeCollapsedDefaultValue'
import { getNodeTitleDOMId } from './utils'

export default function useCollapsed ({
  listContainerRef,
  listRef
}) {
  const [collapsedNodes, setCollapsed] = useState({})
  const pendingAfterCollapsingRef = useRef([])
  const revealRequestRef = useRef(null)
  // using memo because we want to ensure stable reference to the exposed [collapsedNodes, setCollapsed]
  // useState seems to not return stable array on each render
  const collapsedInfo = useMemo(() => [collapsedNodes, setCollapsed], [collapsedNodes, setCollapsed])

  const toggleNodeCollapse = useCallback((node, forceState, revealEntityId) => {
    const nodesToProcess = Array.isArray(node) ? node : [node]

    if (nodesToProcess.length === 0) {
      return
    }

    setCollapsed((prev) => {
      const newState = nodesToProcess.reduce((acu, nodeObj) => {
        let newCollapseState

        if (forceState != null) {
          newCollapseState = forceState === true
        } else {
          const currentCollapsed = prev[node.id] == null ? getEntityTreeCollapsedDefaultValue(node) : prev[node.id]
          newCollapseState = !currentCollapsed
        }

        acu[nodeObj.id] = newCollapseState

        return acu
      }, {})

      const targetNodeReveal = listRef.current.entityNodesById[revealEntityId]
      const isGroupNode = targetNodeReveal != null ? checkIsGroupNode(targetNodeReveal) : false
      const isGroupEntityNode = targetNodeReveal != null ? checkIsGroupEntityNode(targetNodeReveal) : false
      let isEntity = false

      if (targetNodeReveal != null) {
        isEntity = isGroupNode ? isGroupEntityNode : true
      }

      if (revealEntityId != null && isEntity) {
        pendingAfterCollapsingRef.current.push(revealEntityId)
      }

      return {
        ...prev,
        ...newState
      }
    })
  }, [])

  const collapseHandler = useCallback((idOrShortid, state, options = {}) => {
    const { parents, self = true, revealEntityId } = options
    const toCollapse = []
    let entity

    if (idOrShortid._id) {
      entity = storeMethods.getEntityById(idOrShortid._id, false)
    } else if (idOrShortid.shortid) {
      entity = storeMethods.getEntityByShortid(idOrShortid.shortid, false)
    }

    if (!entity) {
      return
    }

    if (entity.__entitySet === 'folders' && self === true) {
      toCollapse.push(entity)
    }

    if (parents === true) {
      let currentEntity = entity

      while (currentEntity != null) {
        if (currentEntity.folder != null) {
          currentEntity = storeMethods.getEntityByShortid(currentEntity.folder.shortid, false)

          if (currentEntity != null) {
            toCollapse.unshift(currentEntity)
          }
        } else {
          currentEntity = null
        }
      }
    }

    toggleNodeCollapse(toCollapse.map((folder) => {
      return listRef.current.entityNodesById[folder._id]
    }), state, revealEntityId)
  }, [listRef, toggleNodeCollapse])

  const tryToScrollToListEl = useCallback(async (elId) => {
    const listContainer = listContainerRef.current
    const revealRequest = Symbol(elId)
    revealRequestRef.current = revealRequest

    if (listContainer == null) {
      return
    }

    while (listContainerRef.current === listContainer && revealRequestRef.current === revealRequest) {
      const el = document.getElementById(elId)

      if (el != null) {
        el.scrollIntoView({ block: 'center', inline: 'center' })
        return
      }

      // An expanded folder can fill the viewport. Scroll through its contents
      // to let the virtual lists render more rows, even within the same root row.
      const scrollTop = listContainer.scrollTop
      listContainer.scrollTop = scrollTop + listContainer.clientHeight

      if (listContainer.scrollTop === scrollTop) {
        return
      }

      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }, [listContainerRef])

  useEffect(() => {
    // we want to trigger this effect anytime collapsedNodes is changed
    if (pendingAfterCollapsingRef.current.length === 0) {
      return
    }

    const pending = pendingAfterCollapsingRef.current

    while (pending.length > 0) {
      const entityId = pending.shift()
      const nodeToReveal = listRef.current.entityNodesById[entityId]

      if (!nodeToReveal) {
        return
      }

      const entityNodeId = getNodeTitleDOMId(nodeToReveal.data)

      if (!entityNodeId) {
        return
      }

      tryToScrollToListEl(entityNodeId)
    }
  }, [collapsedNodes, tryToScrollToListEl])

  return {
    collapsedInfo,
    toggleNodeCollapse,
    collapseHandler
  }
}
