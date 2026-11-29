import { describe, expect, it } from "vitest";
import { cleanSenses, learnerGloss } from "../../src/shared/glosses";

// Shaped like CC-CEDICT entries the play-testers met (play-test fix C2).
describe("learner glosses from dictionary entries", () => {
  it("puts plain senses first and drops surnames, variants and dictionary notation", () => {
    expect(learnerGloss("surname Zhou; Zhou Dynasty (1046–256 BC); to make a circuit; to circle; week; weekly; variant of 周[zhou1]")).toBe("to make a circuit; to circle");
    expect(learnerGloss("old variant of 野[ye3]; field; plain; open space")).toBe("field; plain");
    expect(learnerGloss("photograph; CL:張|张[zhang1],幅[fu2]")).toBe("photograph");
    expect(learnerGloss("song (CL:首[shou3],支[zhi1]); to sing")).toBe("song; to sing");
    expect(learnerGloss("senior high school (abbr. for 高級中學|高级中学[gao1 ji2 zhong1 xue2])")).toBe("senior high school");
    expect(learnerGloss("abbr. for 哈薩克斯坦|哈萨克斯坦[Ha1 sa4 ke4 si1 tan3], Kazakhstan; (interj.) ha!")).toBe("(interj.) ha!");
    expect(learnerGloss("Hui ethnic group (Chinese Muslims); to go back; to return")).toBe("to go back; to return");
  });

  it("turns pointer-only entries into 'same as' and strips pronunciation notes", () => {
    expect(learnerGloss("erhua variant of 麵條|面条[mian4 tiao2]")).toBe("same as 面条");
    expect(learnerGloss("see 未可厚非[wei4 ke3 hou4 fei1]")).toBe("same as 未可厚非");
    expect(learnerGloss("who; also pr. [shui2]")).toBe("who");
    expect(learnerGloss("classifier for buildings (Taiwan pr. [chuang2])")).toBe("classifier for buildings");
    expect(learnerGloss("two (colloquial equivalent of 兩個|两个)")).toBe("two (colloquial equivalent of 两个)");
  });

  it("keeps register-marked and long senses after the plain ones", () => {
    expect(cleanSenses("(literary) to call out; to shout; to cry")).toEqual(["to shout", "to cry", "(literary) to call out"]);
    expect(cleanSenses("the five Liang of the Sixteen Kingdoms, namely: Former Liang 前涼|前凉 (314-376); cool; cold")[0]).toBe("cool");
  });

  it("keeps a name when there is nothing else, and is null for nothing", () => {
    expect(learnerGloss("Beijing, capital of the People's Republic of China")).toBe("Beijing, capital of the People's Republic of China");
    expect(learnerGloss(null)).toBeNull();
    expect(learnerGloss("")).toBeNull();
  });
});
