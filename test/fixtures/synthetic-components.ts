/**
 * A few lines shaped like Make Me a Hanzi's dictionary.txt, written for tests.
 * Not the real file and not HSK content. They cover the synthetic vocabulary's
 * characters (样, 例, 词, 同, 形) and three extra ones that share 样's sound.
 */
export const SYNTHETIC_COMPONENT_LINES = [
  { character: "样", pinyin: ["yàng"], decomposition: "⿰木羊", radical: "木", etymology: { type: "pictophonetic", hint: "tree", phonetic: "羊", semantic: "木" } },
  { character: "羊", pinyin: ["yáng"], decomposition: "？", radical: "羊", etymology: { type: "pictographic", hint: "A sheep's head" } },
  { character: "洋", pinyin: ["yáng"], decomposition: "⿰氵羊", radical: "氵", etymology: { type: "pictophonetic", hint: "water", phonetic: "羊", semantic: "氵" } },
  { character: "养", pinyin: ["yǎng"], decomposition: "⿱⺷介", radical: "八", etymology: { type: "pictophonetic", hint: "feed", phonetic: "羊", semantic: "介" } },
  { character: "例", pinyin: ["lì"], decomposition: "⿰亻列", radical: "亻", etymology: { type: "pictophonetic", hint: "person", phonetic: "列", semantic: "亻" } },
  { character: "词", pinyin: ["cí"], decomposition: "⿰讠司", radical: "讠", etymology: { type: "pictophonetic", hint: "speech", phonetic: "司", semantic: "讠" } },
  { character: "同", pinyin: ["tóng"], decomposition: "⿵冂一口", radical: "口", etymology: null },
  { character: "形", pinyin: ["xíng"], decomposition: "⿰开彡", radical: "彡" },
  { character: "木", pinyin: ["mù"], decomposition: "？", radical: "木" },
].map((x) => JSON.stringify(x));

export const SYNTHETIC_COMPONENTS_TEXT = `${SYNTHETIC_COMPONENT_LINES.join("\n")}\nnot json\n`;
