// 十帖方劑 — 配伍比例取自原方。當歸補血湯就是黃芪五份配當歸一份，分毫不改。
// brewSec is wall-clock; the 炮製小屋 unlocks parallel furnace slots at Lv.3 and Lv.5.

export const FORMULAS = [
  {
    id: 'ju_hua_cha', zh: '菊花茶', py: 'Jú Huā Chá', en: 'Chrysanthemum Tea',
    source: '民間常方', effect: '清熱明目，疏散風熱。',
    ingredients: [{ id: 'ju_hua', qty: 3 }],
    brewSec: 30, price: 70, xp: 12, unlockLevel: 1,
  },
  {
    id: 'gan_cao_gan_jiang', zh: '甘草乾薑湯', py: 'Gān Cǎo Gān Jiāng Tāng', en: 'Licorice & Ginger Decoction',
    source: '《傷寒論》', effect: '溫肺復陽，主治肺痿吐涎沫。',
    ingredients: [{ id: 'gan_cao', qty: 4 }, { id: 'gan_jiang', qty: 2 }],
    brewSec: 45, price: 420, xp: 30, unlockLevel: 5,
  },
  {
    id: 'yin_qiao_jian', zh: '銀翹解毒飲', py: 'Yín Qiào Jiě Dú Yǐn', en: 'Honeysuckle & Mint Draught',
    source: '《溫病條辨》銀翹散化裁', effect: '辛涼透表，清熱解毒。',
    ingredients: [{ id: 'jin_yin_hua', qty: 3 }, { id: 'bo_he', qty: 2 }, { id: 'gan_cao', qty: 1 }],
    brewSec: 60, price: 320, xp: 34, unlockLevel: 5,
  },
  {
    id: 'shan_zha_xiao_shi', zh: '山楂消食茶', py: 'Shān Zhā Xiāo Shí Chá', en: 'Hawthorn Digestive Tea',
    source: '民間常方', effect: '消食化積，理氣和中。',
    ingredients: [{ id: 'shan_zha', qty: 3 }, { id: 'chen_pi', qty: 1 }],
    brewSec: 50, price: 260, xp: 28, unlockLevel: 5,
  },
  {
    id: 'qi_ju_ming_mu', zh: '杞菊明目飲', py: 'Qǐ Jú Míng Mù Yǐn', en: 'Goji & Chrysanthemum Eye Tonic',
    source: '《醫級》杞菊地黃丸化裁', effect: '滋腎養肝，明目。',
    ingredients: [{ id: 'gou_qi_zi', qty: 3 }, { id: 'ju_hua', qty: 2 }],
    brewSec: 55, price: 220, xp: 26, unlockLevel: 6,
  },
  {
    id: 'er_chen_tang', zh: '二陳湯', py: 'Èr Chén Tāng', en: 'Two Aged Ingredients Decoction',
    source: '《太平惠民和劑局方》', effect: '燥濕化痰，理氣和中。',
    ingredients: [{ id: 'chen_pi', qty: 2 }, { id: 'fu_ling', qty: 2 }, { id: 'gan_cao', qty: 1 }],
    brewSec: 75, price: 540, xp: 44, unlockLevel: 6,
  },
  {
    id: 'si_jun_zi_tang', zh: '四君子湯', py: 'Sì Jūn Zǐ Tāng', en: 'Four Gentlemen Decoction',
    source: '《太平惠民和劑局方》', effect: '益氣健脾，主治脾胃氣虛。',
    ingredients: [{ id: 'ren_shen', qty: 1 }, { id: 'fu_ling', qty: 1 }, { id: 'shan_yao', qty: 1 }, { id: 'gan_cao', qty: 1 }],
    brewSec: 110, price: 1180, xp: 82, unlockLevel: 10,
  },
  {
    id: 'dang_gui_bu_xue', zh: '當歸補血湯', py: 'Dāng Guī Bǔ Xuè Tāng', en: 'Angelica Blood-Tonifying Decoction',
    source: '《內外傷辨惑論》', effect: '補氣生血。黃芪五份配當歸一份。',
    ingredients: [{ id: 'huang_qi', qty: 5 }, { id: 'dang_gui', qty: 1 }],
    brewSec: 120, price: 1450, xp: 96, unlockLevel: 8,
  },
  {
    id: 'du_zhong_qiang_jin', zh: '杜仲強筋湯', py: 'Dù Zhòng Qiáng Jīn Tāng', en: 'Eucommia Sinew-Strengthening Decoction',
    source: '補腎壯骨常方', effect: '補肝腎，強筋骨，止腰痛。',
    ingredients: [{ id: 'du_zhong', qty: 3 }, { id: 'dang_gui', qty: 1 }],
    brewSec: 130, price: 980, xp: 88, unlockLevel: 8,
  },
  {
    id: 'ling_zhi_an_shen', zh: '靈芝安神湯', py: 'Líng Zhī Ān Shén Tāng', en: 'Reishi Spirit-Calming Decoction',
    source: '補氣安神常方', effect: '補氣安神，止咳平喘。',
    ingredients: [{ id: 'ling_zhi', qty: 2 }, { id: 'gan_cao', qty: 2 }, { id: 'gou_qi_zi', qty: 2 }],
    brewSec: 150, price: 1320, xp: 105, unlockLevel: 9,
  },
];

export const FORMULA_BY_ID = Object.fromEntries(FORMULAS.map((f) => [f.id, f]));
