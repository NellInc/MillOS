/** For a sentence that wraps: no line ends in a sign whose amount starts the next. */
export const keepSigns = (text: string): string => text.replace(/([-+−])(?=£)/g, '$1\u2060');
