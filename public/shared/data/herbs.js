// 十七味藥材 — 性味歸經功效取自歷代本草，以列舉值存放供各畫面運算。
//
// growWaters : how many waterings a plant needs before it is ready.
// growSec    : total growing seconds, split evenly across the watering segments.
//              A segment only starts counting once that watering is given, so a
//              plant parked mid-cycle waits for you indefinitely.
// yield/price/xp/seed drive the seed shop, market and levelling curves.

export const HERBS = [
  {
    id: 'bo_he', zh: '薄荷', py: 'Bò Hé', en: 'Field Mint', latin: 'Mentha haplocalyx',
    form: 'leaf', nature: 'cool', flavours: ['acrid'], meridians: ['lung', 'liver'],
    effect: '疏散風熱，清利頭目，疏肝行氣。',
    colors: { leaf: '#7FBF6A', stem: '#4E8C46', accent: '#C9E6A4' },
    unlockLevel: 1, seed: 8, growSec: 24, growWaters: 2, yield: 3, price: 7, xp: 4,
  },
  {
    id: 'ju_hua', zh: '菊花', py: 'Jú Huā', en: 'Chrysanthemum', latin: 'Chrysanthemum morifolium',
    form: 'flower', nature: 'cool', flavours: ['sweet', 'bitter'], meridians: ['lung', 'liver'],
    effect: '疏散風熱，平肝明目，清熱解毒。',
    colors: { leaf: '#6FA85C', stem: '#4C7C42', accent: '#F2DC72' },
    unlockLevel: 1, seed: 12, growSec: 36, growWaters: 2, yield: 3, price: 12, xp: 6,
  },
  {
    id: 'gan_jiang', zh: '乾薑', py: 'Gān Jiāng', en: 'Dried Ginger', latin: 'Zingiber officinale',
    form: 'root', nature: 'hot', flavours: ['acrid'], meridians: ['spleen', 'stomach', 'kidney', 'heart', 'lung'],
    effect: '溫中散寒，回陽通脈，溫肺化飲。',
    colors: { leaf: '#8FC46F', stem: '#5C8F4A', accent: '#E8C56A' },
    unlockLevel: 2, seed: 26, growSec: 54, growWaters: 3, yield: 3, price: 16, xp: 9,
  },
  {
    id: 'gou_qi_zi', zh: '枸杞子', py: 'Gǒu Qǐ Zǐ', en: 'Goji Berry', latin: 'Lycium barbarum',
    form: 'berry', nature: 'neutral', flavours: ['sweet'], meridians: ['liver', 'kidney'],
    effect: '滋補肝腎，益精明目。',
    colors: { leaf: '#63A055', stem: '#4A7840', accent: '#D8453A' },
    unlockLevel: 2, seed: 30, growSec: 60, growWaters: 3, yield: 3, price: 18, xp: 10,
  },
  {
    id: 'zi_su_ye', zh: '紫蘇葉', py: 'Zǐ Sū Yè', en: 'Perilla Leaf', latin: 'Perilla frutescens',
    form: 'leaf', nature: 'warm', flavours: ['acrid'], meridians: ['lung', 'spleen'],
    effect: '解表散寒，行氣和胃，解魚蟹毒。',
    colors: { leaf: '#8A5C9E', stem: '#5E3E72', accent: '#C79AD8' },
    unlockLevel: 3, seed: 42, growSec: 72, growWaters: 3, yield: 3, price: 22, xp: 12,
  },
  {
    id: 'jin_yin_hua', zh: '金銀花', py: 'Jīn Yín Huā', en: 'Honeysuckle Flower', latin: 'Lonicera japonica',
    form: 'flower', nature: 'cold', flavours: ['sweet'], meridians: ['lung', 'heart', 'stomach'],
    effect: '清熱解毒，疏散風熱。',
    colors: { leaf: '#5F9C52', stem: '#47773E', accent: '#F5F0C8' },
    unlockLevel: 3, seed: 55, growSec: 90, growWaters: 3, yield: 3, price: 28, xp: 15,
  },
  {
    id: 'shan_zha', zh: '山楂', py: 'Shān Zhā', en: 'Hawthorn Fruit', latin: 'Crataegus pinnatifida',
    form: 'berry', nature: 'warm', flavours: ['sour', 'sweet'], meridians: ['spleen', 'stomach', 'liver'],
    effect: '消食化積，行氣散瘀。',
    colors: { leaf: '#68A356', stem: '#4E7B41', accent: '#C43B2E' },
    unlockLevel: 4, seed: 68, growSec: 105, growWaters: 3, yield: 3, price: 34, xp: 18,
  },
  {
    id: 'huang_lian', zh: '黃連', py: 'Huáng Lián', en: 'Coptis Rhizome', latin: 'Coptis chinensis',
    form: 'root', nature: 'cold', flavours: ['bitter'], meridians: ['heart', 'spleen', 'stomach', 'liver', 'gallbladder', 'large_intestine'],
    effect: '清熱燥濕，瀉火解毒。',
    colors: { leaf: '#5E8F4C', stem: '#446B38', accent: '#D9B02E' },
    unlockLevel: 4, seed: 88, growSec: 140, growWaters: 3, yield: 2, price: 62, xp: 22,
  },
  {
    id: 'chen_pi', zh: '陳皮', py: 'Chén Pí', en: 'Tangerine Peel', latin: 'Citrus reticulata',
    form: 'bark', nature: 'warm', flavours: ['acrid', 'bitter'], meridians: ['spleen', 'lung'],
    effect: '理氣健脾，燥濕化痰。',
    colors: { leaf: '#5C9A4E', stem: '#7A5230', accent: '#E8913A' },
    unlockLevel: 5, seed: 105, growSec: 170, growWaters: 4, yield: 3, price: 52, xp: 26,
  },
  {
    id: 'gan_cao', zh: '甘草', py: 'Gān Cǎo', en: 'Licorice Root', latin: 'Glycyrrhiza uralensis',
    form: 'root', nature: 'neutral', flavours: ['sweet'], meridians: ['heart', 'lung', 'spleen', 'stomach'],
    effect: '補脾益氣，清熱解毒，祛痰止咳，調和諸藥。',
    colors: { leaf: '#7DAE5B', stem: '#5B8442', accent: '#E0C878' },
    unlockLevel: 5, seed: 120, growSec: 190, growWaters: 4, yield: 3, price: 58, xp: 28,
  },
  {
    id: 'shan_yao', zh: '山藥', py: 'Shān Yào', en: 'Chinese Yam', latin: 'Dioscorea opposita',
    form: 'vine', nature: 'neutral', flavours: ['sweet'], meridians: ['spleen', 'lung', 'kidney'],
    effect: '補脾養胃，生津益肺，補腎澀精。',
    colors: { leaf: '#74B25E', stem: '#568A46', accent: '#EFE4C4' },
    unlockLevel: 6, seed: 140, growSec: 215, growWaters: 4, yield: 3, price: 66, xp: 32,
  },
  {
    id: 'fu_ling', zh: '茯苓', py: 'Fú Líng', en: 'Poria', latin: 'Wolfiporia extensa',
    form: 'fungus', nature: 'neutral', flavours: ['sweet', 'bland'], meridians: ['heart', 'lung', 'spleen', 'kidney'],
    effect: '利水滲濕，健脾寧心。',
    colors: { leaf: '#B9AE94', stem: '#8A7F68', accent: '#EFE9DA' },
    unlockLevel: 6, seed: 165, growSec: 240, growWaters: 4, yield: 3, price: 78, xp: 36,
  },
  {
    id: 'huang_qi', zh: '黃芪', py: 'Huáng Qí', en: 'Astragalus Root', latin: 'Astragalus membranaceus',
    form: 'root', nature: 'warm', flavours: ['sweet'], meridians: ['spleen', 'lung'],
    effect: '補氣升陽，固表止汗，利水消腫，托毒生肌。',
    colors: { leaf: '#7FB35F', stem: '#5C8646', accent: '#E4CE6E' },
    unlockLevel: 7, seed: 195, growSec: 275, growWaters: 4, yield: 3, price: 92, xp: 42,
  },
  {
    id: 'du_zhong', zh: '杜仲', py: 'Dù Zhòng', en: 'Eucommia Bark', latin: 'Eucommia ulmoides',
    form: 'bark', nature: 'warm', flavours: ['sweet'], meridians: ['liver', 'kidney'],
    effect: '補肝腎，強筋骨，安胎。',
    colors: { leaf: '#568F48', stem: '#6B4A2E', accent: '#B98C4E' },
    unlockLevel: 7, seed: 230, growSec: 310, growWaters: 4, yield: 3, price: 108, xp: 48,
  },
  {
    id: 'dang_gui', zh: '當歸', py: 'Dāng Guī', en: 'Angelica Root', latin: 'Angelica sinensis',
    form: 'root', nature: 'warm', flavours: ['sweet', 'acrid'], meridians: ['liver', 'heart', 'spleen'],
    effect: '補血活血，調經止痛，潤腸通便。',
    colors: { leaf: '#6FA357', stem: '#4F7A3E', accent: '#C98A5E' },
    unlockLevel: 8, seed: 280, growSec: 360, growWaters: 5, yield: 3, price: 132, xp: 56,
  },
  {
    id: 'ling_zhi', zh: '靈芝', py: 'Líng Zhī', en: 'Reishi Mushroom', latin: 'Ganoderma lucidum',
    form: 'fungus', nature: 'neutral', flavours: ['sweet'], meridians: ['heart', 'lung', 'liver', 'kidney'],
    effect: '補氣安神，止咳平喘。',
    colors: { leaf: '#8E3B28', stem: '#6B2C1E', accent: '#E0A45C' },
    unlockLevel: 9, seed: 360, growSec: 430, growWaters: 5, yield: 2, price: 235, xp: 68,
  },
  {
    id: 'ren_shen', zh: '人參', py: 'Rén Shēn', en: 'Ginseng', latin: 'Panax ginseng',
    form: 'root', nature: 'warm', flavours: ['sweet', 'bitter'], meridians: ['spleen', 'lung', 'heart', 'kidney'],
    effect: '大補元氣，復脈固脫，補脾益肺，生津安神。',
    colors: { leaf: '#5F9E4C', stem: '#457438', accent: '#F0E2BE' },
    unlockLevel: 10, seed: 480, growSec: 520, growWaters: 5, yield: 2, price: 380, xp: 88,
  },
];

export const HERB_BY_ID = Object.fromEntries(HERBS.map((h) => [h.id, h]));

export const herb = (id) => HERB_BY_ID[id];
