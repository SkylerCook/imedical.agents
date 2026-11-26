'use strict';
// 患者、医护与业务标识号码的脱敏：把可定位到具体人的信息替换为类型占位。
// 采集入口（buildItem）、报告渲染（redact）、推送（push-notify）共用同一套规则，
// 保证「落盘即脱敏」与「残留检测」判定一致。
//
// 规则分三层：
//   L1 显式键名（JSON / key=value），只认白名单键，避免误伤药品名、方法名
//   L2 中文标签（患者、医师、住院号…），标签与值整体替换
//   L3 标签后直接跟汉字时的人名判定：常见姓氏 + 停用词 + 虚词裁决
// 裸号码只认「结构可验证」的身份证与手机号，traceId 等业务长数字不会被误伤。

const PLACEHOLDERS = {
  patient: '<患者>',
  name: '<姓名>',
  doctor: '<医师>',
  nurse: '<护士>',
  operator: '<操作员>',
  pharmacist: '<药师>',
  technician: '<技师>',
  employeeNo: '<工号>',
  inpatientNo: '<住院号>',
  outpatientNo: '<门诊号>',
  visitNo: '<就诊号>',
  medicalRecordNo: '<病历号>',
  bedNo: '<床号>',
  cardNo: '<卡号>',
  idCard: '<身份证>',
  phone: '<手机号>',
};

// 常见单姓（百家姓前 150 左右）。高混淆字（家/成/白/于/方 等）保留，
// 由停用词兜底，避免为了少数误伤而漏掉真实姓名。
const SURNAMES = [
  '王', '李', '张', '刘', '陈', '杨', '黄', '赵', '吴', '周', '徐', '孙', '马', '朱', '胡', '郭',
  '何', '高', '林', '罗', '郑', '梁', '谢', '宋', '唐', '许', '韩', '冯', '邓', '曹', '彭', '曾',
  '肖', '田', '董', '袁', '潘', '于', '蒋', '蔡', '余', '杜', '叶', '程', '苏', '魏', '吕', '丁',
  '任', '沈', '姚', '卢', '姜', '崔', '钟', '谭', '陆', '汪', '范', '金', '石', '廖', '贾', '夏',
  '韦', '付', '方', '白', '邹', '孟', '熊', '秦', '邱', '江', '尹', '薛', '闫', '段', '雷', '侯',
  '龙', '史', '陶', '黎', '贺', '顾', '毛', '郝', '龚', '邵', '万', '钱', '严', '覃', '武', '戴',
  '莫', '孔', '向', '汤', '包', '屈', '简', '左', '戚', '关', '褚', '荆', '项', '储', '穆', '戚',
  '蓝', '闵', '季', '娄', '郎', '鲁', '昌', '苗', '凤', '花', '俞', '柳', '酆', '鲍', '费', '廉',
  '岑', '薛', '雷', '倪', '滕', '殷', '罗', '毕', '郝', '邬', '安', '常', '乐', '傅', '皮', '卞',
  '齐', '康', '伍', '余', '元', '卜', '顾', '孟', '平', '黄', '和', '穆', '萧', '尹', '湛', '汪',
];

// 复姓：候选 4 字时优先按复姓整体脱敏
const COMPOUND_SURNAMES = [
  '欧阳', '太史', '端木', '上官', '司马', '东方', '独孤', '南宫', '万俟', '闻人', '夏侯', '诸葛',
  '尉迟', '公羊', '赫连', '澹台', '皇甫', '宗政', '濮阳', '公冶', '太叔', '申屠', '公孙', '慕容',
  '仲孙', '钟离', '长孙', '宇文', '司徒', '鲜于', '司空', '闾丘', '子车', '亓官', '司寇', '巫马',
  '公西', '颛孙', '壤驷', '公良', '漆雕', '乐正', '宰父', '谷梁', '拓跋', '夹谷', '轩辕', '令狐',
  '段干', '百里', '呼延', '东郭', '南门', '羊舌', '微生', '梁丘', '左丘', '西门', '第五',
];

// 标签后候选词不是人名的常见后缀/名词，命中即不脱敏
const STOPWORDS = [
  '信息', '列表', '详情', '数据', '记录', '服务', '中心', '管理', '查询', '主索引', '视图',
  '类型', '状态', '对象', '入院', '出院', '转科', '费用', '医嘱', '诊断', '处方', '病历', '档案',
  '就诊', '挂号', '预约', '床位', '病区', '科室', '医生站', '护士站', '资料', '历史', '轨迹',
  '日志', '报错', '异常', '失败', '超时', '在线', '离线', '家属', '同意', '成功', '全程', '程序',
  '方向', '白色', '石头', '龙头', '史上', '向上', '汤药', '万一', '金额', '程度', '任务', '任命',
  '流程', '标志', '余额', '费用', '单位', '名称', '标识', '字段', '接口', '服务端', '客户端',
  '是否', '已有', '未', '无', '全部', '部分', '批量', '导出', '打印', '保存', '提交', '删除',
  '修改', '新增', '入参', '出参', '返回', '调用', '请求', '响应', '校验', '解析', '转换',
];

// 人名候选串里表示「姓名到此结束」的虚词，决定 3 字候选的截断长度
const PARTICLES = new Set([
  '的', '已', '在', '是', '了', '后', '前', '时', '中', '内', '外', '于', '从', '未', '不', '无',
  '将', '被', '把', '和', '与', '或', '等', '也', '都', '就', '才', '又', '再', '还', '因', '由',
  '向', '对', '给', '让', '使', '致', '至', '从', '往', '向',
]);

// 显式键名 → 类型。键名比较前会去掉 _ - 并转小写
const KEY_ALIASES = {
  patientname: 'patient', patname: 'patient', hzxm: 'patient', brxm: 'patient',
  patientid: 'patient', patientno: 'patient', patid: 'patient', patno: 'patient',
  personid: 'patient', personcode: 'patient', psnno: 'patient',
  doctorname: 'doctor', physicianname: 'doctor', ysxm: 'doctor', maindoctorname: 'doctor',
  doctorid: 'doctor', doctorno: 'doctor', ysgh: 'employeeNo',
  admdr: 'doctor', regdr: 'doctor', billdr: 'doctor', admdocdr: 'doctor', currentbeddr: 'doctor',
  ctcareprovid: 'doctor', ctcareprovcode: 'doctor',
  nursename: 'nurse', hsxm: 'nurse', nurseid: 'nurse',
  operatorname: 'operator', empname: 'operator', employeename: 'operator', staffname: 'operator',
  opername: 'operator', czrxm: 'operator', operatorid: 'operator',
  userid: 'operator', usercode: 'operator', username: 'operator', loginusername: 'operator',
  createusername: 'operator', updateusername: 'operator', editusername: 'operator', opercode: 'operator',
  createuserdr: 'operator', updateuserdr: 'operator',
  empno: 'employeeNo', employeeno: 'employeeNo', jobno: 'employeeNo', staffno: 'employeeNo',
  ygbh: 'employeeNo', gh: 'employeeNo', workno: 'employeeNo', empcode: 'employeeNo',
  doctorcode: 'doctor', nursecode: 'nurse',
  inpatientno: 'inpatientNo', admissionno: 'inpatientNo', ipno: 'inpatientNo', zyh: 'inpatientNo',
  hospitalno: 'inpatientNo', inhospitalno: 'inpatientNo', mradmid: 'inpatientNo',
  outpatientno: 'outpatientNo', opno: 'outpatientNo', mzh: 'outpatientNo', clinicno: 'outpatientNo',
  visitno: 'visitNo', visitid: 'visitNo', jzlsid: 'visitNo', jzlsh: 'visitNo',
  outpatientvisitno: 'visitNo', episodeid: 'visitNo', regno: 'visitNo', mdtrtid: 'visitNo',
  mrno: 'medicalRecordNo', medicalrecordno: 'medicalRecordNo', mrn: 'medicalRecordNo',
  bah: 'medicalRecordNo', caseno: 'medicalRecordNo', medicalno: 'medicalRecordNo',
  bedno: 'bedNo', bedcode: 'bedNo', bc: 'bedNo', bed: 'bedNo',
  cardno: 'cardNo', kh: 'cardNo', healthcardno: 'cardNo', socialcardno: 'cardNo',
  medicalcardno: 'cardNo', admcardno: 'cardNo', mdtrtcertno: 'cardNo',
  idcard: 'idCard', idcardno: 'idCard', idno: 'idCard', sfzh: 'idCard', idnumber: 'idCard',
  certno: 'idCard', identityno: 'idCard', identitycard: 'idCard',
  phone: 'phone', mobile: 'phone', tel: 'phone', telephone: 'phone', contactphone: 'phone',
  phoneno: 'phone', lxdh: 'phone', sjh: 'phone', mobilephone: 'phone',
};

// 按标签归类；同一类型内长标签优先，避免「患者姓名」被「患者」先吃掉
const NAME_LABELS = [
  ['patient', ['患者姓名', '病人姓名', '患者', '病人', '病员']],
  ['doctor', ['主治医师', '主任医师', '接诊医师', '开单医师', '申请医师', '操作医师', '报告医师', '医师', '医生']],
  ['nurse', ['责任护士', '护士']],
  ['operator', ['操作员']],
  ['pharmacist', ['药师']],
  ['technician', ['技师']],
  ['name', ['姓名']],
];

const NUMBER_LABELS = [
  ['inpatientNo', ['住院流水号', '住院号']],
  ['outpatientNo', ['门诊流水号', '门诊号']],
  ['visitNo', ['就诊流水号', '就诊号']],
  ['medicalRecordNo', ['病历号', '病案号']],
  ['bedNo', ['床位号', '床号']],
  ['cardNo', ['就诊卡号', '社保卡号', '卡号']],
  ['idCard', ['身份证号码', '身份证号', '身份证', '证件号']],
  ['phone', ['手机号码', '联系电话', '电话号码', '联系方式', '手机号', '手机']],
  ['employeeNo', ['工号']],
];

const PLACEHOLDER_RE = /^<[\u4e00-\u9fa5]{1,6}>$/;
const PROVINCE_CODES = new Set([
  '11', '12', '13', '14', '15', '21', '22', '23', '31', '32', '33', '34', '35', '36', '37',
  '41', '42', '43', '44', '45', '46', '50', '51', '52', '53', '54', '61', '62', '63', '64', '65',
]);
const ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const ID_CHECK_CODES = '10X98765432';

const cache = new WeakMap();

function unique(list) { return [...new Set(list)]; }

function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function normalize(source) {
  const src = source && typeof source === 'object' ? source : {};
  if (cache.has(src)) return cache.get(src);
  const placeholders = { ...PLACEHOLDERS, ...(src.placeholders || {}) };
  const surnames = new Set(unique(SURNAMES.concat(src.surnames || [])));
  const compounds = new Set(unique(COMPOUND_SURNAMES.concat(src.compoundSurnames || [])));
  const stopwords = new Set(unique(STOPWORDS.concat(src.stopwords || [])));
  const keyAliases = { ...KEY_ALIASES };
  for (const [k, v] of Object.entries(src.keyAliases || {})) {
    keyAliases[String(k).toLowerCase().replace(/[_-]/g, '')] = v;
  }
  const nameTypes = new Set(NAME_LABELS.map(([t]) => t));
  const labelType = new Map();
  for (const [type, labels] of NAME_LABELS) for (const l of labels) labelType.set(l, type);
  const numberType = new Map();
  for (const [type, labels] of NUMBER_LABELS) for (const l of labels) numberType.set(l, type);

  const nameAlt = [...labelType.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  const numberAlt = [...numberType.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|');
  const keyAlt = Object.keys(keyAliases).sort((a, b) => b.length - a.length).map(escapeRe).join('|');

  const n = {
    enabled: src.enabled !== false,
    placeholders,
    surnames,
    compounds,
    stopwords,
    keyAliases,
    nameTypes,
    labelType,
    numberType,
    extraRules: Array.isArray(src.extraRules) ? src.extraRules : [],
    // 裸值三类：数字+单位（床号 5床）、ASCII token、中文姓名；引号值单独走 dq/sq
    reKey: new RegExp(`(?<![A-Za-z0-9_])(${keyAlt})(["']?\\s*[=:]\\s*)(?:"([^"]*)"|'([^']*)'|([A-Za-z0-9]+[\\u4e00-\\u9fa5]|[A-Za-z0-9_-]+|[\\u4e00-\\u9fa5]{1,4}))`, 'gi'),
    // 日志里内嵌的转义 JSON：\"LOGON.USERCODE\":\"20141\"
    reKeyEsc: new RegExp(`(?<![A-Za-z0-9_])(${keyAlt})\\\\"\\s*:\\s*\\\\"([^"\\\\]*)`, 'gi'),
    reName: new RegExp(`(${nameAlt})(\\s*(?:[：:]\\s*|[（(【\\[\\s]*))([\\u4e00-\\u9fa5]{1,4}|[A-Za-z]{1,4}\\d{1,10})([\\]）)】]?)`, 'g'),
    reNumber: new RegExp(`(${numberAlt})(\\s*(?:[：:]\\s*|[（(【\\[\\s]+))([A-Za-z0-9-]{2,20})([\\]）)】]?)`, 'g'),
    // 裸号码边界排除字母：errorHash 等十六进制串里会出现形似手机的 11 位数字
    reId18: /(?<![0-9A-Za-z])(\d{6}(?:18|19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx])(?![0-9A-Za-z])/g,
    reId15: /(?<![0-9A-Za-z])(\d{6}\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3})(?![0-9A-Za-z])/g,
    rePhone: /(?<![0-9A-Za-z])(1[3-9]\d{9})(?![0-9A-Za-z])/g,
  };
  cache.set(src, n);
  return n;
}

function isPlaceholder(v, n) {
  if (!v) return false;
  if (PLACEHOLDER_RE.test(v)) return true;
  return Object.values(n.placeholders).includes(v);
}

function hasStopword(text, n) {
  if (n.stopwords.has(text)) return true;
  for (let len = text.length - 1; len >= 2; len -= 1) {
    if (n.stopwords.has(text.slice(0, len))) return true;
  }
  return false;
}

// 返回实际应脱敏的字数；0 表示判定为非人名
function nameMaskLength(run, n) {
  if (run.length < 2) return 0;
  if (n.stopwords.has(run)) return 0;
  const compound = run.slice(0, 2);
  if (run.length >= 4 && n.compounds.has(compound)) return 4;
  if (!n.surnames.has(run[0])) return 0;
  if (hasStopword(run, n)) return 0;
  if (run.length === 2) return 2;
  const third = run[2];
  if (PARTICLES.has(third)) return 2;
  if (run.length >= 4 && n.stopwords.has(run.slice(2))) return 2;
  return 3;
}

function maskableValue(keyNorm, type, bare, n) {
  if (!n.nameTypes.has(type)) return /\d/.test(bare);
  const idish = /(?:id|no|number)$/.test(keyNorm);
  if (idish) return /\d/.test(bare);
  // 姓名键的值也可能是纯数字工号或长 ID（userCode=10273 / createUserDr=<hash>）
  return /^[\u4e00-\u9fa5]{1,4}$/.test(bare)
    || /^[A-Za-z]{1,4}\d{1,10}$/.test(bare)
    || /^[A-Za-z]{2,12}$/.test(bare)
    || /^\d{1,12}$/.test(bare)
    || (/^[A-Za-z0-9_-]{6,}$/.test(bare) && /\d/.test(bare));
}

function stageKey(text, n, collect) {
  return text.replace(n.reKey, (match, key, sep, dq, sq, bare) => {
    const keyNorm = key.toLowerCase().replace(/[_-]/g, '');
    const type = n.keyAliases[keyNorm];
    if (!type) return match;
    const ph = n.placeholders[type] || n.placeholders.name || '<***>';
    const value = dq !== undefined ? dq : (sq !== undefined ? sq : bare);
    if (value === undefined || value === '' || isPlaceholder(value, n)) return match;
    if (dq !== undefined || sq !== undefined) {
      if (collect) collect.push(type);
      return key + sep + (dq !== undefined ? `"${ph}"` : `'${ph}'`);
    }
    if (/^(?:null|undefined|none|unknown|nil)$/i.test(bare)) return match;
    if (!maskableValue(keyNorm, type, bare, n)) return match;
    if (collect) collect.push(type);
    return key + sep + ph;
  });
}

// 日志里内嵌的转义 JSON：\"LOGON.USERCODE\":\"20141\"，值后紧跟 \" 由原文本保留
function stageKeyEsc(text, n, collect) {
  return text.replace(n.reKeyEsc, (match, key, value) => {
    const type = n.keyAliases[key.toLowerCase().replace(/[_-]/g, '')];
    if (!type || !value || isPlaceholder(value, n)) return match;
    if (!maskableValue(key.toLowerCase().replace(/[_-]/g, ''), type, value, n)) return match;
    if (collect) collect.push(type);
    return match.slice(0, match.length - value.length) + (n.placeholders[type] || n.placeholders.name || '<***>');
  });
}

function stageLabel(text, n, collect) {
  let out = text.replace(n.reName, (match, label, sep, raw, close) => {
    const type = n.labelType.get(label) || 'name';
    if (n.stopwords.has(raw)) return match;
    const ph = n.placeholders[type] || n.placeholders.name;
    if (/[A-Za-z]/.test(raw)) {
      if (collect) collect.push(type);
      return ph;
    }
    const mask = nameMaskLength(raw, n);
    if (mask === 0) return match;
    if (collect) collect.push(type);
    return ph + raw.slice(mask);
  });
  out = out.replace(n.reNumber, (match, label, sep, raw, close) => {
    if (!/\d/.test(raw)) return match;
    if (isPlaceholder(raw, n)) return match;
    const type = n.numberType.get(label);
    if (!type) return match;
    if (collect) collect.push(type);
    return n.placeholders[type] || '<***>';
  });
  return out;
}

function provinceOf(id) {
  return id.slice(0, 2);
}

function validId18(id) {
  if (!PROVINCE_CODES.has(provinceOf(id))) return false;
  const year = Number(id.slice(6, 10));
  const month = Number(id.slice(10, 12));
  const day = Number(id.slice(12, 14));
  if (!(year >= 1900 && year <= new Date().getFullYear())) return false;
  if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= 31)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i += 1) sum += Number(id[i]) * ID_WEIGHTS[i];
  return ID_CHECK_CODES[sum % 11] === id[17].toUpperCase();
}

function validId15(id) {
  if (!PROVINCE_CODES.has(provinceOf(id))) return false;
  const month = Number(id.slice(8, 10));
  const day = Number(id.slice(10, 12));
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function stageBare(text, n, collect) {
  let out = text.replace(n.reId18, (m) => {
    if (!validId18(m)) return m;
    if (collect) collect.push('idCard');
    return n.placeholders.idCard;
  });
  out = out.replace(n.reId15, (m) => {
    if (!validId15(m)) return m;
    if (collect) collect.push('idCard');
    return n.placeholders.idCard;
  });
  out = out.replace(n.rePhone, (m) => {
    if (collect) collect.push('phone');
    return n.placeholders.phone;
  });
  return out;
}

function stageExtra(text, n, collect) {
  let out = text;
  for (const rule of n.extraRules) {
    if (!rule || !rule.re) continue;
    let re;
    try {
      re = new RegExp(rule.re, rule.flags || 'g');
    } catch {
      console.warn('[WARN] pii.extraRules 存在非法正则，已跳过');
      continue;
    }
    const ph = n.placeholders[rule.type] || n.placeholders.name || '<***>';
    out = out.replace(re, (m) => {
      if (isPlaceholder(m, n)) return m;
      if (collect) collect.push(rule.type || 'name');
      return ph;
    });
  }
  return out;
}

function sanitize(text, cfg) {
  const n = normalize(cfg);
  if (!n.enabled || text === undefined || text === null) return String(text === undefined || text === null ? '' : text);
  let out = String(text);
  out = stageKey(out, n);
  out = stageKeyEsc(out, n);
  out = stageLabel(out, n);
  out = stageBare(out, n);
  out = stageExtra(out, n);
  return out;
}

function detect(text, cfg) {
  const n = normalize(cfg);
  if (!n.enabled || text === undefined || text === null) return [];
  const hits = [];
  let out = String(text);
  out = stageKey(out, n, hits);
  out = stageKeyEsc(out, n, hits);
  out = stageLabel(out, n, hits);
  out = stageBare(out, n, hits);
  out = stageExtra(out, n, hits);
  return unique(hits);
}

module.exports = {
  PLACEHOLDERS, KEY_ALIASES, nameMaskLength,
  sanitize, detect,
};