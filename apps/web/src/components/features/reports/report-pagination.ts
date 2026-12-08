export function reportPageEnds(rowHeights: readonly number[], firstCapacity: number, nextCapacity: number) {
  const ends: number[] = [];
  let used = 0;
  let capacity = firstCapacity;

  rowHeights.forEach((height, index) => {
    if (used + height > capacity && (used > 0 || ends.length === 0)) {
      ends.push(index);
      used = 0;
      capacity = nextCapacity;
    }
    used += height;
  });

  return [...ends, rowHeights.length];
}
