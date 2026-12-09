/**
 * How far past the view a long list draws its rows (owner, 9 Dec: "i can't get to the bottom of the pane"). Safari's
 * engine, which the Mac window uses, lets a react-virtuoso list scroll only over the rows it has drawn, not over the
 * space it keeps for those not drawn yet, so the end of a list stopped 263 to 527 px short. Drawing well past the view
 * means the last rows are drawn before you reach them. Every Virtuoso list takes it (apps/web/test/scroll-end.test.ts).
 */
export const END_REACH = { top: 600, bottom: 1600 }
