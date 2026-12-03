/**
 * Move rules used by the boards.
 */
function applyMove(state, path, isBranch) {
  const newState = { edgeNodesIds: [...state.edgeNodesIds], pathsTaken: [...state.pathsTaken, path.id], visitedNodesIds: [...state.visitedNodesIds] };
  const isS = newState.visitedNodesIds.includes(path.start);
  const targetId = isS ? path.end : path.start;
  const sourceId = isS ? path.start : path.end;
  const edgeIndex = newState.edgeNodesIds.indexOf(sourceId);

  if (isBranch && edgeIndex === -1) newState.edgeNodesIds.push(targetId);
  else if (edgeIndex !== -1) newState.edgeNodesIds.splice(edgeIndex, 1, targetId);
  else newState.edgeNodesIds.push(targetId);

  if (!newState.visitedNodesIds.includes(targetId)) newState.visitedNodesIds.push(targetId);
  return newState;
}

function getLegalMoves(anchors, currentLineVisited, taken, blocked, card, paths, nodeMap) {
  return paths.filter(p => {
    if (taken.includes(p.id) || (blocked && blocked.has(p.id))) return false;
    const canS = anchors.includes(p.start);
    const canE = anchors.includes(p.end);
    if (!canS && !canE) return false;
    const targetId = canS ? p.end : p.start;
    if (currentLineVisited.includes(targetId)) return false;
    const node = nodeMap.get(targetId);
    return node && (card === 'wild' || node.shape === 'wild' || node.shape === card);
  });
}
