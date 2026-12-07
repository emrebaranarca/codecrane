// The CodeCrane mark as a grid, shared by the logo and the sharing card.

/** `#` crane and floor, `o` the block on the hook, `w` a lit window, `.` the yellow ground. */
export const MARK = [
  '................',
  '................',
  '...##...........',
  '..############..',
  '..############..',
  '...##......#....',
  '...##......#....',
  '...##.....ooo...',
  '...##.....ooo...',
  '...##...........',
  '...##...........',
  '...###########..',
  '...##w#w#w#w##..',
  '...###########..',
  '................',
  '................',
];
export const COLORS: Record<string, [number, number, number]> = {
  '.': [0xf2, 0xb0, 0x1e],
  '#': [0x14, 0x20, 0x2b],
  o: [0xff, 0xff, 0xff],
  w: [0xf2, 0xb0, 0x1e],
};
