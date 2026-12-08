export function widgetOrder(ids, saved) {
  return [...new Set([...saved.filter(id => ids.includes(id)), ...ids])];
}

export function moveWidget(ids, id, by) {
  const index = ids.indexOf(id);
  const target = index + by;
  if (index < 0 || target < 0 || target >= ids.length) return ids;
  const moved = ids.slice();
  moved.splice(target, 0, ...moved.splice(index, 1));
  return moved;
}

export function dropWidget(ids, id, target) {
  const from = ids.indexOf(id);
  const to = ids.indexOf(target);
  if (from < 0 || to < 0 || from === to) return ids;
  const order = ids.slice();
  order.splice(to, 0, ...order.splice(from, 1));
  return order;
}

// The main widget always leads; the others keep their relative order.
export function withMain(ids, main) {
  return ids.includes(main) ? [main, ...ids.filter(id => id !== main)] : ids;
}
