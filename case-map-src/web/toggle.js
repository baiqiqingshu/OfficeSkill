export function toggleLabels(root, name) {
  const toggles = root.columnToggles
  return toggles && Object.hasOwn(toggles, name) && Array.isArray(toggles[name]) ? toggles[name] : null
}

export function fieldValue(root, node, name) {
  const value = node.fields && Object.hasOwn(node.fields, name) ? node.fields[name] : ''
  if (typeof value === 'string' && value) return value
  return node.type === 'case' ? toggleLabels(root, name)?.[0] ?? '' : ''
}
