const { DOMParser } = require('@xmldom/xmldom')
const { nodeListToArray, getClosestEl, findChildNode } = require('./utils')

const removeCommentRegExp = /__docxRemove(\d+)__/

const validTargets = {
  paragraph: 'w:p',
  row: 'w:tr',
  column: 'w:tc',
  table: 'w:tbl'
}

module.exports = function processRemove (removeMap, xmlStr) {
  const doc = new DOMParser().parseFromString(`<docxXml>${xmlStr}</docxXml>`)

  const removeComments = []
  const pending = [doc.documentElement]

  while (pending.length > 0) {
    const el = pending.pop()

    if (el.childNodes == null) {
      continue
    }

    for (let i = 0; i < el.childNodes.length; i++) {
      const childEl = el.childNodes[i]

      if (childEl.nodeType === 8) {
        const match = removeCommentRegExp.exec(childEl.nodeValue)

        if (match != null) {
          const id = parseInt(match[1], 10)
          removeComments.push([id, childEl])
        }
      } else {
        pending.push(childEl)
      }
    }
  }

  for (const [id, commentEl] of removeComments) {
    const removeComment = () => {
      const parentElOfCall = commentEl.parentNode

      parentElOfCall.removeChild(commentEl)

      if (parentElOfCall.childNodes.length === 0) {
        parentElOfCall.parentNode.removeChild(parentElOfCall)
      }
    }

    if (!removeMap.has(id)) {
      removeComment()
      continue
    }

    const removeData = removeMap.get(id)

    if (removeData.value) {
      const targetElName = validTargets[removeData.target]

      if (!targetElName) {
        throw new Error(`Invalid target "${removeData.target}" for docxRemove`)
      }

      if (removeData.target === 'column') {
        const cellEl = getClosestEl(commentEl, targetElName)
        const tableEl = cellEl != null ? getClosestEl(cellEl, 'w:tbl') : null

        if (cellEl == null || tableEl == null) {
          removeComment()
          continue
        }

        removeTableColumn(tableEl, cellEl)

        // the call was in a merged cell that was kept (only its span was reduced)
        if (cellEl.parentNode != null) {
          removeComment()
        }

        continue
      }

      const targetEl = getClosestEl(commentEl, targetElName)

      if (targetEl) {
        targetEl.parentNode.removeChild(targetEl)
      } else {
        removeComment()
      }
    } else {
      removeComment()
    }
  }

  const items = nodeListToArray(doc.documentElement.childNodes)

  return items.map((el) => el.toString()).join('')
}

function removeTableColumn (tableEl, cellEl) {
  const rowEl = getClosestEl(cellEl, 'w:tr')
  const cellLayout = rowEl != null ? getRowCellsLayout(rowEl).cells.find((item) => item.cellEl === cellEl) : null

  if (cellLayout == null) {
    return
  }

  // the column is identified by its grid column index (not the cell position),
  // because the cell position for the same column can change across rows (gridBefore, gridSpan)
  const columnIdx = cellLayout.start

  for (const currentRowEl of findChildNode('w:tr', tableEl, true)) {
    const layout = getRowCellsLayout(currentRowEl)

    if (columnIdx < layout.gridBefore) {
      decrementIntValEl(layout.gridBeforeEl)
      continue
    }

    const targetCell = layout.cells.find((item) => columnIdx >= item.start && columnIdx < item.start + item.span)

    if (targetCell != null) {
      if (targetCell.span > 1) {
        decrementIntValEl(targetCell.gridSpanEl)
      } else {
        currentRowEl.removeChild(targetCell.cellEl)

        if (findChildNode('w:tc', currentRowEl, true).length === 0) {
          tableEl.removeChild(currentRowEl)
        }
      }

      continue
    }

    if (layout.gridAfter > 0 && columnIdx >= layout.end && columnIdx < layout.end + layout.gridAfter) {
      decrementIntValEl(layout.gridAfterEl)
    }
  }

  const remainingRowEls = findChildNode('w:tr', tableEl, true)

  if (remainingRowEls.length === 0) {
    tableEl.parentNode.removeChild(tableEl)
    return
  }

  const tblGridEl = findChildNode('w:tblGrid', tableEl)
  const gridColEls = tblGridEl != null ? findChildNode('w:gridCol', tblGridEl, true) : []
  const removedGridColEl = gridColEls[columnIdx]

  // remove the w:gridCol and distribute its width into the remaining columns
  // (in proportion to their widths) so the table keeps its total width
  if (removedGridColEl != null) {
    const removedWidth = getIntAttr(removedGridColEl, 'w:w', 0)

    tblGridEl.removeChild(removedGridColEl)
    gridColEls.splice(columnIdx, 1)

    if (gridColEls.length > 0 && removedWidth > 0) {
      const widths = gridColEls.map((el) => getIntAttr(el, 'w:w', 0))
      const remainingTotal = widths.reduce((acc, w) => acc + w, 0)
      let distributed = 0

      const newWidths = widths.map((w) => {
        const extra = remainingTotal > 0
          ? Math.floor(removedWidth * (w / remainingTotal))
          : Math.floor(removedWidth / widths.length)

        distributed += extra

        return w + extra
      })

      // the rounding remainder goes to the last column
      newWidths[newWidths.length - 1] += removedWidth - distributed

      gridColEls.forEach((el, idx) => {
        el.setAttribute('w:w', newWidths[idx].toString())
      })
    }
  }

  const gridColWidths = gridColEls.map((gridColEl) => getIntAttr(gridColEl, 'w:w', 0))

  for (const currentRowEl of remainingRowEls) {
    for (const item of getRowCellsLayout(currentRowEl).cells) {
      const tcPrEl = findChildNode('w:tcPr', item.cellEl)
      const tcWEl = tcPrEl != null ? findChildNode('w:tcW', tcPrEl) : null

      if (tcWEl == null) {
        continue
      }

      const type = tcWEl.getAttribute('w:type')

      // only fixed widths are updated, pct/auto widths are kept as they are
      if (type !== '' && type != null && type !== 'dxa') {
        continue
      }

      const width = gridColWidths.slice(item.start, item.start + item.span).reduce((acc, w) => acc + w, 0)

      tcWEl.setAttribute('w:w', width.toString())
    }
  }
}

// returns the grid columns that each cell of the row covers (start index and span),
// taking into account the w:gridBefore/w:gridAfter of the row and the w:gridSpan of the cells
function getRowCellsLayout (rowEl) {
  const trPrEl = findChildNode('w:trPr', rowEl)
  const gridBeforeEl = trPrEl != null ? findChildNode('w:gridBefore', trPrEl) : null
  const gridAfterEl = trPrEl != null ? findChildNode('w:gridAfter', trPrEl) : null
  const gridBefore = getIntVal(gridBeforeEl, 0)
  const gridAfter = getIntVal(gridAfterEl, 0)

  const cells = []
  let current = gridBefore

  for (const cellEl of findChildNode('w:tc', rowEl, true)) {
    const tcPrEl = findChildNode('w:tcPr', cellEl)
    const gridSpanEl = tcPrEl != null ? findChildNode('w:gridSpan', tcPrEl) : null
    const span = Math.max(getIntVal(gridSpanEl, 1), 1)

    cells.push({ cellEl, gridSpanEl, start: current, span })

    current += span
  }

  return {
    gridBefore,
    gridBeforeEl,
    gridAfter,
    gridAfterEl,
    cells,
    end: current
  }
}

// decrements the w:val of the element, or removes the element when there is nothing left
// (w:gridBefore/w:gridAfter at 1, w:gridSpan when it would become 1 which is the default)
function decrementIntValEl (el) {
  if (el == null) {
    return
  }

  const value = getIntVal(el, 1)
  const minValue = el.nodeName === 'w:gridSpan' ? 2 : 1

  if (value <= minValue) {
    el.parentNode.removeChild(el)
    return
  }

  el.setAttribute('w:val', (value - 1).toString())
}

function getIntVal (el, defaultValue) {
  return el != null ? getIntAttr(el, 'w:val', defaultValue) : defaultValue
}

function getIntAttr (el, attrName, defaultValue) {
  const value = parseInt(el.getAttribute(attrName), 10)
  return isNaN(value) ? defaultValue : value
}
