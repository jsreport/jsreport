const NODE_TYPE = 'dataTemplateNodeType'

module.exports = {
  content,
  start,
  end,
  render
}

function content (value) {
  return { [NODE_TYPE]: 'content', value }
}

function start (value) {
  return { [NODE_TYPE]: 'start', value }
}

function end (value) {
  return { [NODE_TYPE]: 'end', value }
}

function render (nodes, { indent = '' } = {}) {
  const lines = []
  let depth = 0

  const print = (value) => {
    lines.push(indent !== '' ? `${indent.repeat(depth)}${value}` : value)
  }

  const walk = (node) => {
    if (node == null) {
      return
    }

    if (typeof node === 'string') {
      print(node)
      return
    }

    if (Array.isArray(node)) {
      for (const child of node) {
        walk(child)
      }

      return
    }

    const nodeType = node[NODE_TYPE]

    if (nodeType === 'content') {
      print(node.value)
    } else if (nodeType === 'start') {
      print(node.value)
      depth++
    } else if (nodeType === 'end') {
      if (depth === 0) {
        throw new Error(`Data template has an end of block "${node.value}" without a start`)
      }

      depth--
      print(node.value)
    } else if (nodeType == null) {
      walk(node.pre)
      walk(node.children)
      walk(node.post)
    } else {
      throw new Error(`Data template node of type "${nodeType}" is not supported`)
    }
  }

  walk(nodes)

  if (depth !== 0) {
    throw new Error(`Data template has ${depth} block(s) without an end`)
  }

  return lines.join('\n')
}
