// 四氣五味歸經 — the property tables that drive colour, filtering and formula logic.
// Colour values are lifted straight from docs/concept.html so the web build reads
// the same as the original prototype.

export const NATURE = {
  cold:    { zh: '寒', en: 'Cold',    color: '#5C94E0' },
  cool:    { zh: '涼', en: 'Cool',    color: '#75C2D1' },
  neutral: { zh: '平', en: 'Neutral', color: '#B8B89E' },
  warm:    { zh: '溫', en: 'Warm',    color: '#EB9E52' },
  hot:     { zh: '熱', en: 'Hot',     color: '#E05742' },
};

export const NATURE_ORDER = ['cold', 'cool', 'neutral', 'warm', 'hot'];

export const FLAVOUR = {
  acrid: { zh: '辛', en: 'Acrid', color: '#E6E6DB', action: '發散行氣' },
  sweet: { zh: '甘', en: 'Sweet', color: '#EDCC5C', action: '補益緩急' },
  sour:  { zh: '酸', en: 'Sour',  color: '#85C770', action: '收斂固澀' },
  bitter:{ zh: '苦', en: 'Bitter',color: '#CC5752', action: '清熱燥濕' },
  salty: { zh: '鹹', en: 'Salty', color: '#707085', action: '軟堅散結' },
  bland: { zh: '淡', en: 'Bland', color: '#B2BDB2', action: '滲濕利水' },
};

export const FLAVOUR_ORDER = ['acrid', 'sweet', 'sour', 'bitter', 'salty', 'bland'];

// 十二經 — stored as keys so the manual can render them consistently.
export const MERIDIAN = {
  lung: '肺', large_intestine: '大腸', stomach: '胃', spleen: '脾',
  heart: '心', small_intestine: '小腸', bladder: '膀胱', kidney: '腎',
  pericardium: '心包', triple_burner: '三焦', gallbladder: '膽', liver: '肝',
};

// The seven growth forms. Each maps to one .glb holding stage_0/1/2 meshes,
// recoloured per herb through the leaf / stem / accent materials.
export const FORM = {
  leaf:   { model: 'plant_leaf',   zh: '葉' },
  flower: { model: 'plant_flower', zh: '花' },
  root:   { model: 'plant_root',   zh: '根' },
  berry:  { model: 'plant_berry',  zh: '果' },
  vine:   { model: 'plant_vine',   zh: '藤' },
  bark:   { model: 'plant_bark',   zh: '皮' },
  fungus: { model: 'plant_fungus', zh: '菌' },
};

export const natureOf = (k) => NATURE[k];
export const flavourOf = (k) => FLAVOUR[k];
