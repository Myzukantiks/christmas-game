export const layers = [
  { name: 'Рыхлый снег', color: '#e2f2ff', tool: 0, strength: 1, reward: 1 },
  { name: 'Слежавшийся снег', color: '#a0c4dd', tool: 0, strength: 3, reward: 2 },
  { name: 'Лёд', color: '#57b6d6', tool: 1, strength: 8, reward: 5 },
  { name: 'Синий ледник', color: '#3986aa', tool: 2, strength: 20, reward: 12 },
  { name: 'Кристаллическая жила', color: '#867bc1', tool: 3, strength: 38, reward: 24 },
] as const;

export const depthToIce = 4;

export interface Column {
  x: number;
  z: number;
  height: number;
  removed: number;
  hits: number;
}

export function layerAt(depth: number) {
  return layers[depth < 2 ? 0 : depth < depthToIce ? 1 : depth < 11 ? 2 : depth < 18 ? 3 : 4];
}

export function createMound(): Column[] {
  const columns: Column[] = [];
  for (let z = -30; z <= 30; z++) {
    for (let x = -34; x <= 34; x++) {
      const radius = (x / 34) ** 2 + (z / 30) ** 2;
      const ripples = Math.sin(x * .64 + z * .29) * .54 + Math.cos(z * .7) * .4;
      const height = Math.floor(25 * (1 - radius) + ripples);
      if (height > 0) columns.push({ x, z, height, removed: 0, hits: 0 });
    }
  }
  return columns;
}

export function dig(column: Column, tool = 0, power = 1) {
  if (column.removed === column.height) return 0;
  const layer = layerAt(column.removed);
  if (tool < layer.tool) return 0;
  column.hits += power;
  if (column.hits < layer.strength) return 0;
  column.hits = 0;
  column.removed++;
  return layer.reward;
}

export function nextColumn(columns: Column[], current: Column) {
  let closest: Column | undefined;
  let distance = Infinity;
  for (const column of columns) {
    if (column.removed === column.height) continue;
    const candidateDistance = (column.x - current.x) ** 2 + (column.z - current.z) ** 2;
    if (candidateDistance < distance) {
      closest = column;
      distance = candidateDistance;
    }
  }
  return closest;
}
