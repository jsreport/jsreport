const { DOMParser } = require('@xmldom/xmldom')
const recursiveStringReplaceAsync = require('../recursiveStringReplaceAsync')
const { serializeXml } = require('../utils')

module.exports = async (files) => {
  const documentFile = files.find(f => f.path === 'word/document.xml')

  documentFile.data = await recursiveStringReplaceAsync(
    documentFile.data.toString(),
    '<w:p[^>]*__block_helper_container__="true"[^>]*>',
    '<!--__block_helper_container__--></w:p>',
    'g',
    async (val, content, hasNestedMatch) => {
      // we parse assuming it can be multiple paragraphs, this can happen
      // when some helper blocks get generated in a loop with conditional parts,
      // paragraphs with start attributes are there but with single end part
      const doc = new DOMParser().parseFromString(`<docxXml>${val}</docxXml>`)

      const results = []

      for (const el of Array.from(doc.documentElement.childNodes)) {
        let output = ''

        if (el.nodeName === 'w:p') {
          output = processParagraphBlockHelperContainer(el)
        } else {
          output = el.toString()
        }

        results.push(output)
      }

      return results.join('')
    }
  )
}

function processParagraphBlockHelperContainer (paragraphEl) {
  paragraphEl.removeAttribute('__block_helper_container__')

  const blockTextNodes = []

  for (const node of Array.from(paragraphEl.getElementsByTagName('w:t'))) {
    if (node.getAttribute('__block_helper__') !== 'true') {
      continue
    }

    node.removeAttribute('__block_helper__')

    // the text node can get content when the start of the node is part of a loop in the paragraph,
    // such text node needs to be preserved. the text node with just whitespaces is removed as before
    if (node.textContent.trim() === '') {
      blockTextNodes.push(node)
    }
  }

  // the text node of the block helper is removed together with its line, the new line can be
  // in the same run of the text node or in other run. the other content of the run (like the text
  // of next loop items) is preserved
  for (const textNode of blockTextNodes) {
    const nextContentNode = findAdjacentContent(textNode, 'nextSibling')

    if (nextContentNode == null) {
      // the block helper is in the last line of the paragraph, there is no new line after it
      // to remove. the line was created by the new line before it, so we remove that one,
      // otherwise the paragraph ends with an empty line
      const prevContentNode = findAdjacentContent(textNode, 'previousSibling')

      // when it is other content (like text or hyperlink), it is in the same line,
      // so there is no new line of the block helper to remove
      if (prevContentNode != null && isNewLine(prevContentNode)) {
        removeRunContent(prevContentNode)
      }
    } else if (isNewLine(nextContentNode)) {
      // remove the new line right after the block helper. when it is other content
      // (like text or hyperlink), it is in the same line, so there is no new line to remove,
      // the next new lines are content of the user
      removeRunContent(nextContentNode)
    }

    removeRunContent(textNode)
  }

  const paragraphChildContentNodesLeft = Array.from(paragraphEl.childNodes).filter((node) => {
    return ['w:r', 'w:fldSimple', 'w:hyperlink', 'w:bookmarkStart', 'w:bookmarkEnd'].includes(node.nodeName)
  })

  if (
    paragraphEl.lastChild != null &&
    paragraphEl.lastChild.nodeName === '#comment' &&
    paragraphEl.lastChild.nodeValue === '__block_helper_container__'
  ) {
    paragraphEl.removeChild(paragraphEl.lastChild)
  }

  if (paragraphChildContentNodesLeft.length === 0) {
    // if there are no more content nodes in the paragraph then remove it
    return ''
  }

  return serializeXml(paragraphEl)
}

// returns the closest content next to the node of the run, skipping the markers. it searches first
// in the same run, then in the sibling runs. when the closest content is not a run (like hyperlink)
// that node is returned. direction is 'nextSibling' or 'previousSibling'
function findAdjacentContent (node, direction) {
  let runChildNode = node[direction]

  while (runChildNode != null) {
    if (!isRunMarker(runChildNode)) {
      return runChildNode
    }

    runChildNode = runChildNode[direction]
  }

  let siblingNode = node.parentNode[direction]

  while (siblingNode != null) {
    if (!isParagraphMarker(siblingNode)) {
      if (siblingNode.nodeName !== 'w:r') {
        return siblingNode
      }

      const runContentNodes = Array.from(siblingNode.childNodes).filter((n) => !isRunMarker(n))

      if (runContentNodes.length > 0) {
        return direction === 'nextSibling' ? runContentNodes[0] : runContentNodes[runContentNodes.length - 1]
      }
    }

    // the run without content is skipped
    siblingNode = siblingNode[direction]
  }

  return null
}

// removes the node from its run, and the run itself if it has no more content
function removeRunContent (node) {
  const rNode = node.parentNode

  rNode.removeChild(node)

  if (Array.from(rNode.childNodes).some((n) => !isRunMarker(n))) {
    return
  }

  for (const childNode of Array.from(rNode.childNodes)) {
    if (['w:bookmarkStart', 'w:bookmarkEnd'].includes(childNode.nodeName)) {
      // move bookmark outside the w:r so it can be preserved
      rNode.parentNode.insertBefore(childNode, rNode)
    }
  }

  rNode.parentNode.removeChild(rNode)
}

// nodes of the paragraph that are not visible content
function isParagraphMarker (node) {
  return node.nodeType !== 1 || [
    'w:bookmarkStart', 'w:bookmarkEnd', 'w:proofErr', 'w:commentRangeStart', 'w:commentRangeEnd',
    'w:permStart', 'w:permEnd'
  ].includes(node.nodeName)
}

// nodes of the run that are not visible content
function isRunMarker (node) {
  return node.nodeType !== 1 || [
    'w:rPr', 'w:lastRenderedPageBreak', 'w:bookmarkStart', 'w:bookmarkEnd'
  ].includes(node.nodeName)
}

// w:br without type is the same as textWrapping. a break with other type
// (page, column) is not a new line, it is preserved
function isNewLine (node) {
  if (node.nodeName === 'w:cr') {
    return true
  }

  return node.nodeName === 'w:br' && ['', 'textWrapping'].includes(node.getAttribute('w:type'))
}
